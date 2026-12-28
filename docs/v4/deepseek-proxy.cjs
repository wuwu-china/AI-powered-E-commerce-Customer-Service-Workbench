'use strict'
// DeepSeek proxy + static server for 格外 V4. Zero third-party dependencies.
// Local demo:   node deepseek-proxy.cjs           (http://localhost:4174/)
// Production:   NODE_ENV=production DEEPSEEK_API_KEY=... node deepseek-proxy.cjs
// The API key stays on the server: env DEEPSEEK_API_KEY (production only), or for local
// development ~/.gewai-deepseek.key / ./.deepseek.local (never include key files in images).
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const PORT = Number(process.env.PORT || process.argv[2] || 4174)
const HOST = process.env.HOST || '0.0.0.0'
const PUBLIC_MODE = process.env.NODE_ENV === 'production'
const ROOT = path.resolve(process.env.STATIC_DIR || path.join(__dirname, '..'))
const ENDPOINT = process.env.DEEPSEEK_ENDPOINT || 'https://api.deepseek.com/chat/completions'
const KEY_FILES = [path.join(os.homedir(), '.gewai-deepseek.key'), path.join(__dirname, '.deepseek.local')]
const MODELS = (process.env.DEEPSEEK_MODELS || 'deepseek-chat,deepseek-reasoner').split(',').map(s => s.trim()).filter(Boolean)
const DEFAULT_MODEL = process.env.DEEPSEEK_MODEL && MODELS.includes(process.env.DEEPSEEK_MODEL) ? process.env.DEEPSEEK_MODEL : MODELS[0]
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 1200)
const MAX_BODY = Number(process.env.MAX_BODY_BYTES || (PUBLIC_MODE ? 65536 : 262144))
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || (PUBLIC_MODE ? 30 : 600))
const ALLOWED_ORIGINS = new Set((process.env.ALLOW_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean))
const INDEX_CANDIDATES = ['格外快时尚客服-v4.html', 'index.html', 'v4/index.html']
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' }

function readKey() {
  if (process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.trim()) return process.env.DEEPSEEK_API_KEY.trim()
  if (PUBLIC_MODE) return ''
  for (const f of KEY_FILES) { try { const k = fs.readFileSync(f, 'utf8').trim(); if (k) return k } catch {} }
  return ''
}
const KEY = readKey()

function findIndex() {
  if (process.env.INDEX_FILE && fs.existsSync(path.join(ROOT, process.env.INDEX_FILE))) return '/' + process.env.INDEX_FILE.replace(/^\/+/, '')
  for (const f of INDEX_CANDIDATES) if (fs.existsSync(path.join(ROOT, f))) return '/' + f
  return '/' + INDEX_CANDIDATES[1]
}
const INDEX_PATH = findIndex()

// --- CORS / origin policy -------------------------------------------------
// Local development keeps permissive CORS (file:// demos send Origin: null).
// Production only allows same-origin requests plus optional ALLOW_ORIGINS.
function originDecision(req) {
  const origin = req.headers.origin
  if (!PUBLIC_MODE) return { ok: true, header: origin || '*' }
  if (!origin) return { ok: true, header: '' }
  let host = ''
  try { host = new URL(origin).host } catch { return { ok: false, header: '' } }
  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  if (ALLOWED_ORIGINS.has(origin) || (reqHost && host === reqHost)) return { ok: true, header: origin }
  return { ok: false, header: '' }
}
function headersFor(req, base, extra) {
  const od = originDecision(req), h = { ...base, ...extra }
  if (od.ok && od.header) { h['Access-Control-Allow-Origin'] = od.header; h['Vary'] = 'Origin' }
  return h
}
function json(req, res, code, data, extra = {}) {
  const h = headersFor(req, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra)
  res.writeHead(code, h)
  res.end(JSON.stringify(data))
}

// --- Simple per-IP rate limit for the LLM endpoint ------------------------
const hits = new Map()
function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean)
  return xff.length ? xff[xff.length - 1] : (req.socket.remoteAddress || 'unknown')
}
function allowRequest(req) {
  if (!(RATE_LIMIT > 0)) return true
  const now = Date.now(), win = 60000, id = clientIp(req)
  let arr = (hits.get(id) || []).filter(t => now - t < win)
  if (arr.length >= RATE_LIMIT) { hits.set(id, arr); return false }
  arr.push(now); hits.set(id, arr)
  if (hits.size > 2000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= win) hits.delete(k)
  return true
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = '', size = 0, done = false
    const fail = (message, statusCode) => { if (done) return; done = true; const e = new Error(message); e.statusCode = statusCode; reject(e) }
    req.on('data', c => {
      if (done) return
      size += c.length
      if (size > MAX_BODY) return fail('请求内容过大', 413)
      s += c
    })
    req.on('end', () => {
      if (done) return
      done = true
      try { resolve(s ? JSON.parse(s) : {}) } catch { const e = new Error('请求格式无效'); e.statusCode = 400; reject(e) }
    })
    req.on('error', e => { if (!done) { done = true; reject(e) } })
  })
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

async function callDeepSeek(body) {
  const started = Date.now(), reasoning = /reasoner/i.test(body.model)
  const payload = { model: body.model, messages: body.messages, max_tokens: body.max_tokens }
  if (!reasoning) { payload.temperature = body.temperature; if (body.json) payload.response_format = { type: 'json_object' } }
  let upstream
  try {
    upstream = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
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

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end() }
  let rel
  try { rel = decodeURIComponent(pathname) } catch { res.writeHead(400); return res.end('bad request') }
  if (rel === '/') rel = INDEX_PATH
  if (rel.includes('\0') || /(^|\/)\./.test(rel)) { res.writeHead(404, { 'X-Content-Type-Options': 'nosniff' }); return res.end('not found') }
  const file = path.resolve(ROOT, '.' + rel)
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('forbidden') }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found') }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    })
    res.end(req.method === 'HEAD' ? undefined : buf)
  })
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1')
  if (u.pathname.startsWith('/api/')) {
    const od = originDecision(req)
    if (!od.ok) return json(req, res, 403, { ok: false, error: '不允许的跨站请求' })
    if (req.method === 'OPTIONS') {
      res.writeHead(204, headersFor(req, { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', 'Cache-Control': 'no-store' }))
      return res.end()
    }
    if (u.pathname === '/api/health' && req.method === 'GET') return json(req, res, 200, { ok: true, configured: !!KEY, model: DEFAULT_MODEL })
    if (u.pathname === '/api/chat' && req.method === 'POST') {
      if (!allowRequest(req)) return json(req, res, 429, { ok: false, error: '请求过于频繁，请稍后再试' }, { 'Retry-After': '60' })
      try {
        const body = sanitize(await readBody(req))
        if (!KEY) return json(req, res, 503, { ok: false, error: '未配置 DeepSeek API Key' })
        const result = await callDeepSeek(body)
        return json(req, res, result.ok ? 200 : 502, result)
      } catch (e) {
        return json(req, res, e?.statusCode || 502, { ok: false, error: e?.message || String(e) })
      }
    }
    return json(req, res, 404, { ok: false, error: 'not found' })
  }
  serveStatic(req, res, u.pathname)
})

server.listen(PORT, HOST, () => {
  const port = server.address().port
  console.log(`[gewai] listening http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${port}/  (root ${ROOT}, index ${INDEX_PATH}${PUBLIC_MODE ? ', production' : ''})`)
  console.log(`[gewai] DeepSeek ${KEY ? 'Key 已配置' : (PUBLIC_MODE ? 'Key 未配置：请设置服务端环境变量 DEEPSEEK_API_KEY' : 'Key 未配置：请设置环境变量 DEEPSEEK_API_KEY 或 ~/.gewai-deepseek.key')}`)
})
function shutdown() { server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 3000).unref() }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown)
