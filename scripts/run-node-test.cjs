const path = require('node:path')
const fs = require('node:fs/promises')
const os = require('node:os')
const { spawn } = require('node:child_process')
const esbuild = require('esbuild')

async function main() {
  const cwd = process.cwd()
  const testEntries = process.argv.slice(2)

  if (testEntries.length === 0) {
    throw new Error('Missing test entry. Usage: node scripts/run-node-test.cjs <test-file.ts> [...]')
  }

  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'weflow-node-test-'))
  const builtFiles = []

  try {
    for (const entry of testEntries) {
      const absEntry = path.resolve(cwd, entry)
      const outFile = path.join(
        tempRoot,
        `${path.basename(entry, path.extname(entry))}.cjs`
      )

      await esbuild.build({
        entryPoints: [absEntry],
        outfile: outFile,
        bundle: true,
        platform: 'node',
        format: 'cjs',
        target: 'node20',
        sourcemap: 'inline',
        external: ['electron']
      })

      builtFiles.push(outFile)
    }

    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--test', ...builtFiles], {
        cwd,
        stdio: 'inherit'
      })

      child.on('exit', (code) => {
        if (code === 0) {
          resolve()
          return
        }
        reject(new Error(`node --test exited with code ${code ?? 'unknown'}`))
      })

      child.on('error', reject)
    })
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
