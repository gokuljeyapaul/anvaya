import { join } from 'node:path'
import process from 'node:process'
import { runnerImport } from 'vite'

// Vite is already here and reads TypeScript, so the evals need no tool of their own.
const { module } = await runnerImport(join(import.meta.dirname, 'main.ts'), { configFile: false, logLevel: 'error' })
process.exitCode = await module.main(process.argv.slice(2))
