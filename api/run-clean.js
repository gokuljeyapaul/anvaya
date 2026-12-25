import { join } from 'node:path'
import process from 'node:process'
import { runnerImport } from 'vite'

const print = (text) => process.stdout.write(`${text}\n`)

try {
  const { module } = await runnerImport(join(import.meta.dirname, 'src/clean.ts'), {
    configFile: false,
    logLevel: 'silent',
  })
  // The same folder as the server on this machine, when nothing else was chosen.
  const settings = {
    ...process.env,
    DATABASE: process.env.DATABASE || 'folder',
    FILES: process.env.FILES || 'folder',
  }
  process.exitCode = await module.clean(settings, process.argv.slice(2), print)
} catch {
  // The error itself could name a file or a password, and this may be printed in public.
  print('The clean-up could not start.')
  process.exitCode = 1
}
