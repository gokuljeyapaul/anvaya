import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as wait } from 'node:timers/promises'
import { runnerImport } from 'vite'

/**
 * Goes through the public address as a made-up family would, and takes its accounts away again, also after a failure.
 * It needs no key. Anybody can read what it prints: steps, times, and yes or no. It ends with 0 only if all went well.
 * When it could not go on for a reason that says nothing about Anvaya, it ends with 2 for a daily limit, and with 3 when
 * nobody looked at the question in time, because Sarvam doesn't answer.
 *
 *   npm run try-live -- <address>
 */
const HERE = import.meta.dirname
/** Four seconds of a made-up story in a made voice. */
const SOUND = join(HERE, '../tests/recorded/tooth-story-start.webm')
const ANSWER_MS = 30_000
/** The live app catches up once a minute with whatever was left. */
const PATIENCE_MS = 5 * 60_000
const LOOK_AGAIN_MS = 1000
const GOODBYES = 3
const NOBODY_LOOKED = 'nobody_looked'
const LIMITS = ['too_many_tries', 'too_many_files', 'too_long_to_share', 'daily_limit']

const say = (/** @type {string} */ text) => process.stdout.write(`${text}\n`)
const address = addressIn(process.argv[2] ?? '')
const { module } = await runnerImport(join(HERE, '../web/src/api/client.ts'), { configFile: false, logLevel: 'silent' })
/** @type {typeof import('../web/src/api/client').createClient} */
const createClient = module.createClient

/** @typedef {{ email: string, password: string }} Login */
/** Noted before they are opened, so that none is forgotten when an answer gets lost. @type {Login[]} */
const logins = []
let isStopped = false
/** Why it can't go on, as an exit code. */
let heldUp = 0
const HELD_UP = /** @type {Record<number, string>} */ ({
  2: 'A daily limit is reached. So the rest was not tried. Try again tomorrow.',
  3: 'Nobody looked at the question in time. Sarvam may not answer, or its money may be used up. So the rest was not tried.',
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (isStopped = true))

const wentWell = await isDone(goThrough())
const isTidy = await isDone(step('The made-up accounts are gone', goodbye, true))
if (heldUp > 0 && isTidy) say(HELD_UP[heldUp] ?? '')
process.exitCode = isTidy ? (wentWell ? 0 : heldUp || 1) : 1

async function goThrough() {
  const sound = await readFile(SOUND)
  await step('It is well', async () => {
    const { ok } = await (await visit(`${address}/api/health`)).json()
    must(ok === true)
  })
  const arjun = browser()
  await step('An account with a password', () => signUp(arjun, 'Arjun'))
  const teller = { name: 'Raman', callName: 'Appa', language: 'ta-IN' }
  const circle = await step('A circle with Appa in it', () =>
    arjun.does('startCircle', { name: 'Raman family', teller }),
  )
  const { thread, linkUrl } = await step('A spoken question, and a private link', async () => {
    const tellerId = circle.members.find((/** @type {any} */ { joined }) => !joined).id
    const question = { kind: 'audio', audioId: await sends(arjun, 'startUpload', sound) }
    return arjun.does('ask', { circleId: circle.id, tellerId, question, withoutJoining: true })
  })
  const last = async (/** @type {string} */ kind) => {
    const { turns } = await arjun.does('seeThread', { threadId: thread.id })
    return turns.findLast((/** @type {any} */ turn) => turn.kind === kind)
  }
  await step('The question was looked at', () =>
    until(async () => {
      const { check } = await last('question')
      return check === undefined || check.status === 'fine' || (check.status === 'waiting' && NOBODY_LOOKED)
    }),
  )

  const appa = browser(new URL(linkUrl).hash.slice(1))
  await step('Appa opens the link', async () => {
    const { threadId, originalUrl } = await appa.does('seeQuestion')
    must(threadId === thread.id)
    await hears(originalUrl)
  })
  await step('Appa answers aloud', async () => {
    const audioId = await sends(appa, 'startAnswerUpload', sound)
    await appa.does('answer', { audioId, aiAllowed: true })
  })
  const story = await step('The answer was looked at', () => until(() => last('story')))
  await step('Its words are written down', () =>
    until(async () => {
      const { understanding } = await last('story')
      if (understanding?.status === 'daily_limit') throw new Error('daily_limit')
      return understanding?.status === 'ready' && understanding.transcript?.words.length > 0
    }),
  )
  await step('It can be listened to', async () => hears((await arjun.does('play', { turnId: story.id })).url))
  await step('Yes, that’s Appa', async () => {
    must((await arjun.does('confirmSpeaker', { turnId: story.id })).speakerConfirmed)
  })
  await step('It is on the timeline', async () => {
    const { items } = await arjun.does('seeCircleTimeline', { circleId: circle.id })
    must(JSON.stringify(items).includes(story.id))
  })
  await step('Somebody else gets 404', async () => {
    const stranger = browser()
    await signUp(stranger, 'Nila')
    await stranger.isRefused(404, 'seeCircle', { circleId: circle.id })
    await stranger.isRefused(404, 'seeCircleTimeline', { circleId: circle.id })
    await stranger.isRefused(404, 'seeThread', { threadId: thread.id })
    await stranger.isRefused(404, 'play', { turnId: story.id })
  })
  await step('Signed out', async () => {
    await arjun.does('signOut')
    await arjun.isRefused(401, 'seeThread', { threadId: thread.id })
  })
}

/**
 * @template T
 * @param {string} what
 * @param {() => Promise<T>} work
 * @param {boolean} [evenIfStopped]
 * @returns {Promise<T>}
 */
async function step(what, work, evenIfStopped = false) {
  if (isStopped && !evenIfStopped) throw new Error('It was stopped')
  const began = Date.now()
  const tell = (/** @type {string} */ how) => say(`${how}  ${what}, ${((Date.now() - began) / 1000).toFixed(1)} s`)
  try {
    const got = await work()
    tell('yes')
    return got
  } catch (error) {
    // What went wrong could name somebody or hold a link, so it stays here.
    if (error instanceof Error && LIMITS.includes(error.message)) heldUp = 2
    if (error instanceof Error && error.message === NOBODY_LOOKED) heldUp = 3
    tell('no ')
    throw error
  }
}

/** The real web client, with cookies of its own. */
function browser(linkToken = '') {
  const cookies = new Map()
  let status = 0
  const call = createClient({
    baseUrl: `${address}/api`,
    linkToken,
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers)
      headers.set('origin', address)
      if (cookies.size > 0) headers.set('cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '))
      const answer = await visit(url, { ...init, headers })
      for (const set of answer.headers.getSetCookie()) {
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(set) ?? []
        if (set.includes('Max-Age=0')) cookies.delete(name)
        else cookies.set(name, value)
      }
      status = answer.status
      return answer
    },
  })
  const tries = (/** @type {any} */ name, /** @type {any} */ input = {}) => call(name, input)
  return {
    tries,
    /** @returns {Promise<any>} */
    does: async (/** @type {string} */ name, /** @type {object} */ input = {}) => {
      const result = await tries(name, input)
      if (!result.ok) throw new Error(result.error)
      return result.data
    },
    isRefused: async (/** @type {number} */ as, /** @type {string} */ name, /** @type {object} */ input) => {
      const { ok } = await tries(name, input)
      must(!ok && status === as)
    },
  }
}

/** @param {ReturnType<typeof browser>} phone @param {string} name */
async function signUp(phone, name) {
  // Nobody can ever have a mailbox there.
  const login = { email: `${name.toLowerCase()}.${randomUUID()}@try-live.invalid`, password: randomUUID() }
  logins.push(login)
  await phone.does('signUp', { name, language: 'ta-IN', ...login })
}

/** @param {ReturnType<typeof browser>} phone @param {string} start @param {Uint8Array} sound */
async function sends(phone, start, sound) {
  const contentType = 'audio/webm'
  const { audioId, uploadUrl } = await phone.does(start, { contentType, bytes: sound.length })
  const headers = { 'content-type': contentType, 'if-none-match': '*' }
  must((await visit(uploadUrl, { method: 'PUT', headers, body: sound })).ok)
  return audioId
}

async function hears(/** @type {string} */ url) {
  const answer = await visit(url)
  must(answer.ok && (await answer.arrayBuffer()).byteLength > 1000)
}

function visit(/** @type {any} */ url, /** @type {any} */ init = {}) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ANSWER_MS) })
}

function must(/** @type {boolean} */ isSo) {
  if (!isSo) throw new Error('Not as it should be')
}

async function isDone(/** @type {Promise<unknown>} */ work) {
  try {
    await work
    return true
  } catch {
    return false
  }
}

/** Asks until there is something, or until it takes too long. @template T @param {() => Promise<T>} look */
async function until(look) {
  const end = Date.now() + PATIENCE_MS
  let why = 'It took too long'
  while (!isStopped && Date.now() < end) {
    const seen = await look()
    // It may still go on by itself, so this counts only when the time is up.
    why = seen === NOBODY_LOOKED ? seen : 'It took too long'
    if (seen && seen !== NOBODY_LOOKED) return seen
    await wait(LOOK_AGAIN_MS)
  }
  throw new Error(why)
}

/** Everybody comes back on a new phone, closes what they run, and then their account. */
async function goodbye() {
  let left = [...logins]
  for (let tried = 0; tried < GOODBYES && left.length > 0; tried += 1) {
    if (tried > 0) await wait(3 * LOOK_AGAIN_MS)
    const gone = await Promise.all(left.map((login) => leaves(login).catch(() => false)))
    left = left.filter((_, i) => !gone[i])
  }
  must(left.length === 0)
}

/** Whether nobody can come in with it any more. @param {Login} login */
async function leaves(login) {
  const phone = browser()
  if (await isGone(phone, login)) return true
  const proof = { password: login.password }
  const { id } = await phone.does('seeProfile')
  for (const { id: circleId, name, members } of (await phone.does('seeCircles')).items) {
    const runsIt = members.some((/** @type {any} */ one) => one.id === id && one.role === 'core')
    if (runsIt) await phone.does('closeCircle', { circleId, name, proof })
  }
  await phone.does('closeAccount', { proof })
  return isGone(browser(), login)
}

/** @param {ReturnType<typeof browser>} phone @param {Login} login */
async function isGone(phone, login) {
  const result = await phone.tries('signIn', login)
  if (!result.ok && result.error !== 'wrong_credentials') throw new Error(result.error)
  return !result.ok
}

/** Encrypted, unless it is on this machine. */
function addressIn(/** @type {string} */ typed) {
  const url = URL.canParse(typed) ? new URL(typed) : null
  const isSafe = url?.protocol === 'https:' || (url?.protocol === 'http:' && url.hostname === '127.0.0.1')
  if (url && isSafe && `${url.origin}/` === url.href) return url.origin
  say('Say where: npm run try-live -- https://<the address, with nothing after it>')
  process.exit(1)
}
