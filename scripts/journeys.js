import { spawn } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { whereTo } from './where-to.js'

const typed = process.argv.slice(2)
try {
  const { rest } = whereTo(typed)
  const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url))
  const all = [vitest, 'run', '--project', 'journeys', '--reporter', 'verbose', ...rest]
  const running = spawn(process.execPath, all, {
    stdio: 'inherit',
    env: { ...process.env, JOURNEYS: JSON.stringify(typed) },
  })
  running.on('exit', (code) => {
    process.exitCode = code ?? 1
  })
} catch (error) {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
}
