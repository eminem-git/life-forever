const http = require('http')
const fs = require('fs')
const path = require('path')

const host = '127.0.0.1'
const port = 38491
const root = path.resolve(__dirname, '..')
const previewPath = path.join(root, 'branding-preview.html')

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer((req, res) => {
  const urlPath = req.url === '/' ? '/branding-preview.html' : String(req.url || '/')
  const targetPath = path.normalize(path.join(root, urlPath))

  if (!targetPath.startsWith(root)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return
  }

  fs.stat(targetPath, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return
    }
    sendFile(res, targetPath)
  })
})

server.listen(port, host, () => {
  console.log(`branding-preview:${host}:${port}:${previewPath}`)
})
