import './falls.js'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { print, setting } from '../github.js'

// Runs next to the pull request's own code, so there is no key here, and what it writes is believed by nobody.
const [design, most] = [setting('PULL'), 60_000]

/** @type {(program: string, args: string[]) => { ok: boolean, lines: string[] }} */
function run(program, args) {
  const { status, stdout, stderr } = spawnSync(program, args, { cwd: design, encoding: 'utf8', maxBuffer: 50_000_000 })
  const text = `${stdout ?? ''}\n${stderr ?? ''}`.replaceAll(`${design}/`, '').slice(0, most)
  return { ok: status === 0, lines: text.split('\n').filter((line) => line.trim() !== '') }
}

const changed = run('git', ['diff', '--cached', '--name-only', '--diff-filter=AM']).lines
const types = run('npx', ['--no-install', 'tsc', '--noEmit', '-p', 'tsconfig.json'])
const lint = run('npx', ['--no-install', 'eslint', '--max-warnings', '0', '--', ...changed])
const problems = [
  ...(types.ok ? [] : ['Types:', ...types.lines]),
  ...(lint.ok ? [] : ['Rules for code:', ...lint.lines]),
]

const folder = join(setting('WORK'), `checked-${setting('ROUND')}`)
mkdirSync(folder, { recursive: true })
writeFileSync(join(folder, 'checked.json'), JSON.stringify({ problems }))
print(`Types: ${types.ok ? 'fine' : 'not yet'}. Rules for code: ${lint.ok ? 'fine' : 'not yet'}.`)
process.exitCode = 0
