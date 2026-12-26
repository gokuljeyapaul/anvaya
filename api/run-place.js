import { join } from 'node:path'
import process from 'node:process'
import { runnerImport } from 'vite'

const print = (text) => process.stdout.write(`${text}\n`)

try {
  const { module } = await runnerImport(join(import.meta.dirname, 'src/place.ts'), {
    configFile: false,
    logLevel: 'silent',
  })
  const settings = { ...process.env, RUN: process.env.GITHUB_RUN_ID || 'by hand' }
  process.exitCode = await module.place(settings, process.argv.slice(2), print)
} catch {
  // The error itself could name a file or a password, and this may be printed in public.
  print('It could not start.')
  process.exitCode = 1
}
