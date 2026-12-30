'use strict'
const ENDPOINT = process.env.DEEPSEEK_ENDPOINT || 'https://api.deepseek.com/chat/completions'
const MODELS = (process.env.DEEPSEEK_MODELS || 'deepseek-chat,deepseek-reasoner').split(',').map(s => s.trim()).filter(Boolean)
const DEFAULT_MODEL = process.env.DEEPSEEK_MODEL && MODELS.includes(process.env.DEEPSEEK_MODEL) ? process.env.DEEPSEEK_MODEL : MODELS[0]
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 1200)
const MAX_BODY = Number(process.env.MAX_BODY_BYTES || 65536)
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || 30)
const ALLOWED_ORIGINS = new Set((process.env.ALLOW_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean))
const hits = new Map()

function ip(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean)
  return xff.length ? xff[xff.length - 1] : 'unknown'
}
function allowRequest(req) {
  if (!(RATE_LIMIT > 0)) return true
  const now = Date.now(), id = ip(req)
  const arr = (hits.get(id) || []).filter(t => now - t < 60000)
  if (arr.length >= RATE_LIMIT) { hits.set(id, arr); return false }
  arr.push(now); hits.set(id, arr)
  if (hits.size > 2000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= 60000) hits.delete(k)
  return true
}
function originAllowed(req) {
  const origin = req.headers.origin
  if (!origin) return true
  if (ALLOWED_ORIGINS.has(origin)) return true
  try {
    const host = new URL(origin).host
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
    return !!reqHost && host === reqHost
  } catch { return false }
}
function send(req, res, code, data, extra = {}) {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v)
  res.end(JSON.stringify(data))
}
function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body)
    return Promise.resolve().then(() => parseBody(String(req.body)))
  }
  return new Promise((resolve, reject) => {
    let s = '', size = 0, done = false
    const fail = (message, statusCode) => { if (done) return; done = true; const e = new Error(message); e.statusCode = statusCode; reject(e) }
    req.on('data', c => {
      if (done) return
      size += c.length
      if (size > MAX_BODY) return fail('请求内容过大', 413)
      s += c
    })
    req.on('end', () => { if (done) return; done = true; try { resolve(parseBody(s)) } catch (e) { reject(e) } })
    req.on('error', e => { if (!done) { done = true; reject(e) } })
  })
}
function parseBody(s) {
  if (!s) return {}
  if (Buffer.byteLength(s, 'utf8') > MAX_BODY) { const e = new Error('请求内容过大'); e.statusCode = 413; throw e }
  try { return JSON.parse(s) } catch { const e = new Error('请求格式无效'); e.statusCode = 400; throw e }
}
function sanitize(body) {
  const messages = Array.isArray(body.messages)
    ? body.messages.slice(-16).map(m => ({
        role: ['system', 'user', 'assistant'].includes(m?.role) ? m.role : 'user',
        content: String(m?.content ?? '').slice(0, 6000)
      })).filter(m => m.content)
    : []
  if (!messages.length || !messages.some(m => m.role === 'user')) { const e = new Error('消息内容不能为空'); e.statusCode = 400; throw e }
  const model = MODELS.includes(body.model) ? body.model : DEFAULT_MODEL
  const temperature = Math.min(1.2, Math.max(0, Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.2))
  const max_tokens = Math.min(MAX_TOKENS, Math.max(64, Math.round(Number.isFinite(Number(body.max_tokens)) ? Number(body.max_tokens) : 900)))
  return { model, messages, temperature, max_tokens, json: body.json !== false }
}
async function callDeepSeek(key, body) {
  const started = Date.now(), reasoning = /reasoner/i.test(body.model)
  const payload = { model: body.model, messages: body.messages, max_tokens: body.max_tokens }
  if (!reasoning) { payload.temperature = body.temperature; if (body.json) payload.response_format = { type: 'json_object' } }
  let upstream
  try {
    upstream = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000)
    })
  } catch (e) {
    return { ok: false, status: 504, error: e?.name === 'TimeoutError' ? '模型服务响应超时' : '无法连接模型服务' }
  }
  const text = await upstream.text()
  let data; try { data = JSON.parse(text) } catch { data = null }
  if (!upstream.ok) {
    let message = data?.error?.message || text.slice(0, 200)
    if (upstream.status === 401 || upstream.status === 403) message = '模型服务鉴权失败，请检查服务端 DEEPSEEK_API_KEY'
    else if (upstream.status === 402) message = '模型服务余额不足'
    else if (upstream.status === 429) message = '模型服务繁忙，请稍后重试'
    return { ok: false, status: upstream.status, error: message }
  }
  return { ok: true, status: upstream.status, model: data?.model || body.model, content: data?.choices?.[0]?.message?.content || '', usage: data?.usage || null, latency: Date.now() - started }
}

module.exports = async function handler(req, res) {
  if (!originAllowed(req)) return send(req, res, 403, { ok: false, error: '不允许的跨站请求' })
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Cache-Control', 'no-store')
    return res.end()
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(req, res, 405, { ok: false, error: 'Method Not Allowed' }) }
  if (!allowRequest(req)) return send(req, res, 429, { ok: false, error: '请求过于频繁，请稍后再试' }, { 'Retry-After': '60' })
  const key = String(process.env.DEEPSEEK_API_KEY || '').trim()
  try {
    const body = sanitize(await readBody(req))
    if (!key) return send(req, res, 503, { ok: false, error: '未配置 DeepSeek API Key' })
    const result = await callDeepSeek(key, body)
    return send(req, res, result.ok ? 200 : 502, result)
  } catch (e) {
    return send(req, res, e?.statusCode || 502, { ok: false, error: e?.message || String(e) })
  }
}
