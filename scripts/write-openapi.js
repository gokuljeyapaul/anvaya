import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runnerImport } from 'vite'

const FILE = join(import.meta.dirname, '../docs/openapi.json')

const { module } = await runnerImport(join(import.meta.dirname, 'openapi.ts'), {
  configFile: false,
  logLevel: 'silent',
})
await writeFile(FILE, `${JSON.stringify(module.openApi(), null, 2)}\n`)
