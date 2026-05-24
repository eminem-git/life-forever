const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const input = {
  ic08: fs.readFileSync(path.join(root, 'public', 'icon.png')),
  ic09: fs.readFileSync(path.join(root, 'public', 'icon.png')),
  ic10: fs.readFileSync(path.join(root, 'public', 'logo.png'))
}

const chunks = Object.entries(input).map(([type, data]) => {
  const header = Buffer.alloc(8)
  header.write(type, 0, 4, 'ascii')
  header.writeUInt32BE(data.length + 8, 4)
  return Buffer.concat([header, data])
})

const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 8)
const fileHeader = Buffer.alloc(8)
fileHeader.write('icns', 0, 4, 'ascii')
fileHeader.writeUInt32BE(totalLength, 4)

const output = Buffer.concat([fileHeader, ...chunks])
const outputPath = path.join(root, 'resources', 'icons', 'macos', 'icon.icns')
fs.writeFileSync(outputPath, output)
console.log(outputPath)
