import { spawn } from 'node:child_process'
import { createServer, request as ask } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { afterAll, expect, it, vi } from 'vitest'
import { browsersFor, startsLocally, watchTerminal } from '../support/local'
import { freePort } from '../support/terminal'

const SLOW = 60_000
vi.setConfig({ testTimeout: SLOW })
const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const { PATH = '', HOME = '' } = process.env
const start = startsLocally()
const closing: (() => void)[] = []
afterAll(() => {
  for (const close of closing) close()
})

const STEPS = [
  'It is well',
  'An account with a password',
  'A circle with Appa in it',
  'A spoken question, and a private link',
  'The question was looked at',
  'Appa opens the link',
  'Appa answers aloud',
  'The answer was looked at',
  'Its words are written down',
  'It can be listened to',
  'Yes, that’s Appa',
  'It is on the timeline',
  'Somebody else gets 404',
  'Signed out',
  'The made-up accounts are gone',
]

/** One public address, as when it is live: the API at /api, with files beside it. */
async function opensPublicly(breaks: (what: string) => boolean = () => false, settings: Record<string, string> = {}) {
  watchTerminal()
  const port = await freePort()
  const address = `http://127.0.0.1:${String(port)}`
  const local = await start({ DATABASE: 'memory', FILES: 'memory', WEB_ORIGIN: address, ...settings })
  const asked: { what: string; body: string }[] = []
  const secrets = new Set<string>()

  const passOn = async (from: IncomingMessage, to: ServerResponse) => {
    const body = Buffer.from(await buffer(from))
    const { url = '/', method = 'GET', headers } = from
    const what = `${method} ${url.replace(/^\/api/, '')}`
    asked.push({ what, body: body.length < 5000 ? body.toString() : '' })
    if (breaks(what)) {
      to.writeHead(500).end()
      return
    }
    const path = url.startsWith('/api/') ? url.slice(4) : url
    const on = ask(new URL(path, local.url()), { method, headers }, (answer) => {
      answer.on('data', (part: Buffer) => {
        for (const [, one = ''] of part.toString().matchAll(/"([^"]{12,})"/g)) secrets.add(one)
      })
      to.writeHead(answer.statusCode ?? 500, answer.rawHeaders)
      answer.pipe(to)
    })
    on.end(body)
  }
  const server = createServer((from, to) => void passOn(from, to))
  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', resolve)
  })
  closing.push(() => server.close())

  const accounts = () =>
    asked
      .filter(({ what }) => what === 'POST /v1/accounts')
      .map(({ body }) => JSON.parse(body) as { email: string; password: string })
  return {
    address,
    asked,
    accounts,
    /** The made-up people who can still come in. */
    left: async () => {
      const comesIn = browsersFor(local.url, address)
      const tries = accounts().map(({ email, password }) => comesIn()('signIn', { email, password }))
      return (await Promise.all(tries)).filter((one) => one.ok || one.error !== 'wrong_credentials').length
    },
    /** Anybody can read what it prints. */
    expectSaidLittle: (said: string) => {
      for (const line of said.trim().split('\n')) expect(line).toMatch(/^(?:yes|no ) {2}[\w ,’-]+, \d+\.\d s$/)
      for (const { email, password } of accounts()) secrets.add(email).add(password)
      for (const secret of secrets) expect(said).not.toContain(secret)
    },
  }
}

/** Without any setting, let alone a key. */
function tries(...words: string[]) {
  const child = spawn(process.execPath, ['scripts/try-live.js', ...words], { cwd: ROOT, env: { PATH, HOME } })
  let said = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text: Buffer) => (said += text.toString()))
  const ended = new Promise<number | null>((resolve) => child.once('close', resolve))
  const stop = () => child.kill('SIGINT')
  closing.push(stop)
  return { ended, said: () => said, stop }
}

const stepsIn = (said: string, how: 'yes' | 'no ') =>
  [...said.matchAll(/^(yes|no ) {2}(.*), \d+\.\d s$/gm)].flatMap(([, is, step = '']) => (is === how ? [step] : []))

it('goes the whole way with a made-up family, says little, and leaves nobody behind', async () => {
  const place = await opensPublicly()
  const { ended, said } = tries(place.address)
  expect(await ended, said()).toBe(0)
  expect(stepsIn(said(), 'yes')).toEqual(STEPS)
  place.expectSaidLittle(said())

  // No AI for the question, and only one short story, so that a run costs next to nothing.
  expect(place.asked.filter(({ what }) => what.endsWith('/question/answer'))).toHaveLength(1)
  expect(place.asked.some(({ what }) => what.includes('/consents'))).toBe(false)
  expect(place.accounts()).toHaveLength(2)
  for (const { email } of place.accounts()) expect(email).toMatch(/\.invalid$/)
  expect(await place.left()).toBe(0)
})

it('stops at the first thing that is wrong, says no, and still takes its accounts away', async () => {
  const place = await opensPublicly((what) => what.includes('/timeline'))
  const { ended, said } = tries(place.address)
  expect(await ended).toBe(1)
  expect(stepsIn(said(), 'no ')).toEqual(['It is on the timeline'])
  expect(stepsIn(said(), 'yes').at(-1)).toBe('The made-up accounts are gone')
  expect(said()).not.toContain('Signed out')
  place.expectSaidLittle(said())
  expect(place.accounts().length).toBeGreaterThan(0)
  expect(await place.left()).toBe(0)
})

it('takes them away as well when somebody stops it', async () => {
  const place = await opensPublicly()
  const { ended, said, stop } = tries(place.address)
  await expect.poll(said, { timeout: SLOW }).toContain('A circle with Appa in it')
  stop()
  expect(await ended).toBe(1)
  expect(stepsIn(said(), 'yes').at(-1)).toBe('The made-up accounts are gone')
  expect(await place.left()).toBe(0)
})

it('says so when they could not be taken away', async () => {
  const place = await opensPublicly((what) => what === 'POST /v1/me/closure')
  const { ended, said } = tries(place.address)
  expect(await ended).toBe(1)
  expect(stepsIn(said(), 'no ')).toEqual(['The made-up accounts are gone'])
  place.expectSaidLittle(said())
})

it('says so when a daily limit is reached, which is no fault of Anvaya', async () => {
  const place = await opensPublicly(undefined, { NEW_ACCOUNTS_DAILY_MAX: '1' })
  const { ended, said } = tries(place.address)
  expect(await ended, said()).toBe(2)
  expect(stepsIn(said(), 'no ')).toEqual(['Somebody else gets 404'])
  expect(said()).toContain('A daily limit is reached')
  expect(said()).not.toContain('Sarvam')
  expect(await place.left()).toBe(0)
})

it('goes nowhere without a safe address', async () => {
  for (const words of [[], ['anvaya.test'], ['http://anvaya.test'], ['https://anvaya.test/some/page']]) {
    const { ended, said } = tries(...words)
    expect(await ended, words.join()).toBe(1)
    expect(said()).toContain('npm run try-live -- https://')
  }
})
