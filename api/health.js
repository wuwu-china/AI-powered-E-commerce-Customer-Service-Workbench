'use strict'
module.exports = function handler(req, res) {
  res.statusCode = req.method === 'HEAD' ? 200 : 200
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    return res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }))
  }
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat'
  res.end(JSON.stringify({ ok: true, configured: !!String(process.env.DEEPSEEK_API_KEY || '').trim(), model }))
}
