// Runs Wavelength on this laptop, with the same small server files as the live site: node run-local.mjs
// Keys are read from .env.local, which never leaves this laptop.
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const pages = path.join(root, 'public')
const port = Number(process.env.PORT) || 3000
try {
  process.loadEnvFile(path.join(root, '.env.local'))
} catch {
  console.log('No .env.local found, so features that need a key are off.')
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`)
  res.setHeader('Cache-Control', 'no-store')
  const api = /^\/api\/([\w-]+)$/.exec(url.pathname)
  try {
    if (api) {
      let text = ''
      for await (const part of req) if ((text += part).length > 20000) break
      req.query = Object.fromEntries(url.searchParams)
      try { req.body = text ? JSON.parse(text) : undefined } catch { req.body = undefined }
      res.status = (code) => ((res.statusCode = code), res)
      res.json = (data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)) }
      const { default: run } = await import(new URL(`./api/${api[1]}.js`, import.meta.url))
      await run(req, res)
      return
    }
    if (['/', '/index.html', '/concept', '/concept/'].includes(url.pathname)) {
      res.writeHead(302, { Location: '/concept/index.html' }).end()
      return
    }
    const file = path.join(pages, path.normalize(decodeURIComponent(url.pathname)))
    if (!file.startsWith(pages + path.sep)) throw new Error('outside')
    const data = await readFile(file)
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream')
    res.end(data)
  } catch (e) {
    if (api) console.error(e.message)
    if (!res.headersSent) res.statusCode = 404
    res.end('Not found')
  }
})
server.on('error', (e) => {
  console.log(e.code === 'EADDRINUSE' ? `Something is already running on ${port}. Close that Terminal window, or press Control + C in it, then try again.` : e.message)
  process.exit(1)
})
server.listen(port, '127.0.0.1', () => {
  console.log(`\nWavelength is running. Open this in Safari:\n\n  http://localhost:${port}\n\nYouTube Music button: ${process.env.YOUTUBE_API_KEY ? 'ready' : 'needs YOUTUBE_API_KEY in .env.local'}\nPress Control + C to stop.\n`)
})
