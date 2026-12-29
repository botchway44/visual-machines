// Serves the built site (out/) the way Cloudflare does: /docs is docs.html, and a file that is not there is a 404.
// Usage: node tests/e2e/serve.mjs [port]

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../out', import.meta.url))
const port = Number(process.argv[2] ?? 4391)
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
}

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('There is no built site in out/. Run pnpm build first.')
  process.exit(1)
}

const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile()

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  // joined as an absolute path, so that .. cannot leave out/
  const asked = path.join(root, path.normalize('/' + decodeURIComponent(pathname)))
  const file = [asked, `${asked}.html`, path.join(asked, 'index.html')].find(isFile)
  const send = file ?? path.join(root, '404.html')
  res.writeHead(file ? 200 : 404, { 'Content-Type': types[path.extname(send)] ?? 'application/octet-stream' })
  fs.createReadStream(send).pipe(res)
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
