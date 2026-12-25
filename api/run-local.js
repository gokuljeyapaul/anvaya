import { join } from 'node:path'
import process from 'node:process'
import { runnerImport } from 'vite'

// Vite is already here and reads TypeScript, so running locally needs no tool of its own.
const file = join(import.meta.dirname, 'src/local.ts')
const { module } = await runnerImport(file, { configFile: false, logLevel: 'error' })

try {
  // Somebody building wants to find things where they left them.
  const { close } = await module.startLocal({
    ...process.env,
    DATABASE: process.env.DATABASE || 'folder',
    FILES: process.env.FILES || 'folder',
    // Trying the same screen again and again shouldn't use up a day.
    LINKS_DAILY_MAX: process.env.LINKS_DAILY_MAX || '1000',
  })
  const stop = async () => {
    await close()
    process.exit()
  }
  // A second Ctrl+C stops it at once.
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
} catch (error) {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
}
