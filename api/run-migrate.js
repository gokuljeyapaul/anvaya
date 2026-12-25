import { join } from 'node:path'
import process from 'node:process'
import { runnerImport } from 'vite'

const print = (text) => process.stdout.write(`${text}\n`)

try {
  const { module } = await runnerImport(join(import.meta.dirname, 'src/migrate.ts'), {
    configFile: false,
    logLevel: 'silent',
  })
  process.exitCode = await module.migrateLive(process.env, print)
} catch {
  // The error itself could name an address or a password, and this may be printed in public.
  print('The migrations could not start.')
  process.exitCode = 1
}
