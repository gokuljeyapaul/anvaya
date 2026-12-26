import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'
import { clearTimeout } from 'node:timers'
import { fileURLToPath } from 'node:url'

/**
 * Goes through the journeys with our own backend on this machine, and the database, files and logins of the testing
 * place. `npm run place` makes that ready before, and empties it afterwards. Anybody can read what this prints: which
 * journey, how it went, and how long it took.
 */
const FOR_THE_BACKEND = [
  ...['DATABASE_URL', 'DATABASE_CA', 'R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'],
  ...['SUPABASE_URL', 'SUPABASE_SECRET_KEY'],
]
/** With one of these, something could cost money or be sent to somebody. */
const NEVER = ['SARVAM_API_KEY', 'OLLAMA_API_KEY', 'RESEND_API_KEY']
const AS_IT_IS_HERE = {
  APP_ENV: 'building',
  DATABASE: 'supabase',
  FILES: 'r2',
  SIGN_IN: 'supabase',
  EMAIL: 'off',
  AI: 'rehearsal',
  PORT: '0',
  // All journeys together open about 155. Something that opens them without end is stopped.
  NEW_ACCOUNTS_DAILY_MAX: '200',
}
const LONGEST_MS = 22 * 60_000
/** Nearly all the time goes to waiting for a database that is far away, and journeys never meet each other. */
const TOGETHER = 4
const START_MS = 60_000
const PATIENCE_MS = 10_000
const root = fileURLToPath(new URL('..', import.meta.url))
const say = (/** @type {string} */ text) => process.stdout.write(`${text}\n`)

refuseAnywhereElse(process.env)
/** @type {Set<import('node:child_process').ChildProcess>} */
const running = new Set()
let isStopped = false
/** @type {string | null} */
let why = null
for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(signal, () => stop('It was stopped.'))
const limit = setTimeout(() => stop('It took too long, so it was stopped.'), LONGEST_MS)

const troubles = new Map()
/** The journeys that haven't ended. @type {Set<string>} */
const waiting = new Set()
const told = new Set()
const count = { passed: 0, failed: 0, skipped: 0 }
try {
  const url = await startBackend()
  const code = isStopped ? 1 : await goThrough(url, await place('begin-with'))
  say(`${count.passed} went well, ${count.failed} did not, ${count.skipped} were left out.`)
  // For Release, which puts it in its note.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `journeys=${count.passed}\n`)
  process.exitCode = code === 0 && count.passed > 0 && !isStopped ? 0 : 1
} catch {
  say('The backend could not start.')
  process.exitCode = 1
}
clearTimeout(limit)
if (why) say(why)
await Promise.all([...running].map(end))
for (const title of waiting) say(`LEFT   ${title}`)
if (count.passed + count.failed + waiting.size > 0) await place('left-out', { LEFT_OUT: [...waiting].join('\n') })
if (waiting.size > 0) say('The next live test begins with those.')
for (const [what, count] of troubles) say(`The backend noted, ${count} times: ${what}`)

/** @param {NodeJS.ProcessEnv} env */
function refuseAnywhereElse(env) {
  const wrong = [
    env.PLACE !== 'testing' && 'PLACE must be testing.',
    env.R2_BUCKET !== 'anvaya-staging' && 'R2_BUCKET must be exactly anvaya-staging.',
    env.AI && env.AI !== 'rehearsal' && 'AI must be rehearsal.',
    ...NEVER.map((name) => env[name] && `${name} must not be here.`),
  ].filter(Boolean)
  if (wrong.length === 0) return
  say(`${wrong.join('\n')}\nSo nothing was started.`)
  process.exit(1)
}

/** @returns {Promise<string>} where it is */
function startBackend() {
  const secrets = Object.fromEntries(FOR_THE_BACKEND.map((name) => [name, process.env[name]]))
  const backend = start('api/run-local.js', [], { ...secrets, ...AS_IT_IS_HERE }, 'pipe')
  return new Promise((resolve, reject) => {
    const late = setTimeout(reject, START_MS)
    backend.once('exit', reject)
    for (const stream of [backend.stdout, backend.stderr]) {
      stream?.on('data', (/** @type {Buffer} */ text) => {
        const at = /Anvaya is at (http:\/\/127\.0\.0\.1:\d+)/.exec(text.toString())?.[1]
        if (at) {
          clearTimeout(late)
          resolve(at)
        }
        noteTroubles(text.toString())
      })
    }
  })
}

/** Only what our own errors say, which was written to name nobody. Everything else it prints stays here. */
function noteTroubles(/** @type {string} */ text) {
  const ours =
    /The database failed \([\w, ]+\)|(?:R2|Supabase) (?:answered \d{3}|could not be reached \(\w+\)|has had too many tries)/g
  for (const [what] of text.matchAll(ours)) troubles.set(what, (troubles.get(what) ?? 0) + 1)
}

/**
 * What the testing place keeps for the next live test. When that goes wrong, only the order of the journeys changes.
 * @param {string} what
 * @param {Record<string, string>} more
 * @returns {Promise<string>}
 */
function place(what, more = {}) {
  const secrets = Object.fromEntries(FOR_THE_BACKEND.map((name) => [name, process.env[name]]))
  const asked = start('api/run-place.js', ['testing', what], { ...secrets, ...more }, 'pipe')
  let said = ''
  asked.stdout?.setEncoding('utf8').on('data', (text) => (said += text))
  return new Promise((resolve) => asked.once('close', (code) => resolve(code === 0 ? said : '')))
}

/** @param {string} url @param {string} first */
function goThrough(url, first) {
  // Its AI is only a rehearsal, so whatever needs AI costs nothing here.
  const journeys = JSON.stringify(['--at', url, '--with-ai'])
  const options = ['--project', 'journeys', '--maxWorkers=1', '--bail=3', '--reporter=./scripts/says-little.js']
  const together = ['--sequence.concurrent', `--maxConcurrency=${TOGETHER}`]
  const words = ['run', ...options, ...together, ...process.argv.slice(2)]
  const vitest = start('node_modules/vitest/vitest.mjs', words, { JOURNEYS: journeys, JOURNEYS_FIRST: first }, 'ignore')
  createInterface({ input: /** @type {import('node:stream').Readable} */ (vitest.stdio[3]) }).on('line', tellOne)
  return new Promise((resolve) => vitest.once('close', resolve))
}

/**
 * Knows none of the secrets but those it is given, and has its own group, so that all it starts can be ended with it.
 * @param {string} file
 * @param {string[]} words
 * @param {Record<string, string | undefined>} env
 * @param {'pipe' | 'ignore'} stdio
 */
function start(file, words, env, stdio) {
  const others = Object.entries(process.env).filter(([name]) => !FOR_THE_BACKEND.includes(name))
  const child = spawn(process.execPath, [join(root, file), ...words], {
    cwd: root,
    env: { ...Object.fromEntries(others), ...env },
    stdio: ['ignore', stdio, stdio, 'pipe'],
    detached: true,
  })
  running.add(child)
  child.once('exit', () => running.delete(child))
  return child
}

function stop(/** @type {string} */ because) {
  why ??= because
  isStopped = true
  for (const child of running) signal(child, 'SIGTERM')
}

/** Lets it finish what it is doing, for a while. @param {import('node:child_process').ChildProcess} child */
async function end(child) {
  const ended = new Promise((resolve) => child.once('exit', resolve))
  signal(child, 'SIGTERM')
  const late = setTimeout(() => signal(child, 'SIGKILL'), PATIENCE_MS)
  await ended
  clearTimeout(late)
}

/** @param {import('node:child_process').ChildProcess} child @param {NodeJS.Signals} name */
function signal(child, name) {
  try {
    if (child.pid) process.kill(-child.pid, name)
  } catch {
    // It has ended by itself.
  }
}

/** What scripts/says-little.js wrote about one journey. */
function tellOne(/** @type {string} */ line) {
  const { state, title, seconds, where } = JSON.parse(line)
  if (state === 'waiting') {
    waiting.add(title)
    return
  }
  // Vitest tells some a second time once it stops because of too many that went wrong.
  if (told.has(title)) return
  told.add(title)
  waiting.delete(title)
  count[/** @type {keyof typeof count} */ (state)] += 1
  if (state === 'skipped') where && say(`out    ${title}, ${where}`)
  else say(`${state === 'passed' ? 'well ' : 'WRONG'}  ${title}, ${seconds} s${where && `, ${where}`}`)
}
