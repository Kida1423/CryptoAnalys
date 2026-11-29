import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..', 'dist')
const port = Number(process.env.PORT || 4173)

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
}

async function proxy(req, res, upstreamBase, stripPrefix) {
  const url = new URL(req.url, 'http://127.0.0.1')
  const upstreamPath = url.pathname.replace(stripPrefix, '') + url.search
  const upstream = upstreamBase + upstreamPath
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'application/json,text/plain,*/*',
  }
  try {
    const response = await fetch(upstream, { headers })
    const buf = Buffer.from(await response.arrayBuffer())
    res.writeHead(response.status, {
      'Content-Type': response.headers.get('content-type') || 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    })
    res.end(buf)
  } catch (error) {
    res.writeHead(502, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: String(error) }))
  }
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath)
  const type = mime[ext] || 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type })
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  if (url.pathname.startsWith('/api/yahoo')) {
    return proxy(req, res, 'https://query1.finance.yahoo.com', '/api/yahoo')
  }
  if (url.pathname.startsWith('/api/binance')) {
    return proxy(req, res, 'https://data-api.binance.vision', '/api/binance')
  }

  const rel = url.pathname === '/' ? '/index.html' : url.pathname
  const filePath = path.join(root, rel)
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return sendFile(res, filePath)
  }
  return sendFile(res, path.join(root, 'index.html'))
})

if (!fs.existsSync(root)) {
  console.error('dist/ missing. Run npm run build first.')
  process.exit(1)
}

server.listen(port, '127.0.0.1', () => {
  console.log(`CryptoAnalys static+proxy server on http://127.0.0.1:${port}`)
})
