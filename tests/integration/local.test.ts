import { connect } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appaSends, madeUpRecording, startsLocally, watchTerminal } from '../support/local'
import type { Local } from '../support/local'
import { ARJUN, arjunAsksAppa, arjunStartsACircle, must, PAATI, PAATI_LOGIN, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { modelReading } from '../support/sarvam'
import { joins } from '../support/invitations'

/** Long enough for a busy machine to start a database from nothing, twice. */
const SLOW = 30_000
const start = startsLocally()

const portOf = (local: Local) => Number(new URL(local.url()).port)

function answers(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1000 })
    const finish = (answered: boolean) => () => {
      socket.destroy()
      resolve(answered)
    }
    socket.on('connect', finish(true)).on('error', finish(false)).on('timeout', finish(false))
  })
}

const understood = async (asked: Asked) =>
  vi.waitFor(
    async () => {
      expect((await storyIn(asked)).understanding?.status).toBe('ready')
    },
    { timeout: 5000, interval: 25 },
  )

describe('Anvaya on the build machine', () => {
  let printed: () => string
  beforeEach(() => {
    printed = watchTerminal()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  let used = ''
  /** The token in the last link to our website, once an email to this person has been printed. */
  const linkPrintedFor = (email: string) =>
    vi.waitFor(() => {
      const [, token] = [...printed().matchAll(/http:\/\/localhost:5173\/\S*#([\w-]{32,})/g)].at(-1) ?? []
      expect(printed()).toContain(email)
      if (token === undefined || token === used) throw new Error('No new link has been printed')
      used = token
      return token
    })

  it(
    'listens to this machine and nobody else, and gives the port back',
    async () => {
      const local = await start()
      const port = portOf(local)
      expect(await answers('127.0.0.1', port)).toBe(true)
      // Also this machine, but by an address it only has when listening to everyone.
      expect(await answers('127.0.0.2', port)).toBe(false)

      // The port is taken, so this can't start.
      await expect(start({ PORT: String(port) })).rejects.toThrow(String(port))
      await local.close()
      expect(await answers('127.0.0.1', port)).toBe(false)
    },
    SLOW,
  )

  it(
    'accepts changes only from the website it is told about',
    async () => {
      const local = await start({ WEB_ORIGIN: 'http://localhost:4000' })
      const signUp = (origin: string) => local.browser(undefined, origin)('signUp', ARJUN)
      expect(await signUp('http://localhost:5173')).toEqual({ ok: false, error: 'wrong_origin' })
      expect((await signUp('http://localhost:4000')).ok).toBe(true)
    },
    SLOW,
  )

  it('refuses to start as the live app', async () => {
    await expect(start({ APP_ENV: 'live' })).rejects.toThrow(/live/)
  })

  it(
    'prints the emails nobody will receive',
    async () => {
      const local = await start()
      const { arjun, circle } = await arjunStartsACircle(local)
      must(await arjun('invite', { circleId: circle.id, email: PAATI_LOGIN.email, who: { kind: 'new', ...PAATI } }))
      const invitation = await linkPrintedFor(PAATI_LOGIN.email)
      const paati = local.browser()
      must(await joins(paati, invitation, { password: PAATI_LOGIN.password }))

      must(await arjun('requestPasswordReset', { email: 'nobody@example.com' }))
      must(await arjun('requestPasswordReset', { email: ARJUN.email }))
      const reset = await linkPrintedFor(ARJUN.email)
      must(await arjun('finishPasswordReset', { token: reset, password: 'lamp-by-the-river' }))
      must(await local.browser()('signIn', { email: ARJUN.email, password: 'lamp-by-the-river' }))

      expect(printed()).not.toContain('nobody@example.com')
      for (const password of [ARJUN.password, PAATI_LOGIN.password, 'lamp-by-the-river']) {
        expect(printed()).not.toContain(password)
      }
    },
    SLOW,
  )

  it(
    'catches up by itself after a bad moment',
    async () => {
      const outside = globalThis.fetch
      let down = true
      let refused = 0
      vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input)
        if (!url.startsWith('https://ollama.com/')) return outside(input, init)
        if (down) {
          refused += 1
          return Promise.resolve(new Response('', { status: 503 }))
        }
        return Promise.resolve(Response.json(modelReading(JSON.parse(init?.body as string))))
      })
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
      const local = await start({ AI_STORY: 'ollama', OLLAMA_API_KEY: 'a-made-up-key', OLLAMA_MODEL: 'some-model' })
      const asked = await arjunAsksAppa(local)
      await appaSends(local, asked.linkUrl, madeUpRecording(1000), true)
      // Translating, suggesting and directing have each had their bad moment.
      await vi.waitFor(() => {
        expect(refused).toBe(3)
      })
      expect((await storyIn(asked)).understanding?.status).toBe('waiting')

      down = false
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      await understood(asked)
    },
    SLOW,
  )

  it(
    'finishes what it is doing before it closes, so nothing is stuck afterwards',
    async () => {
      const local = await start()
      const asked = await arjunAsksAppa(local)
      await appaSends(local, asked.linkUrl, madeUpRecording(1000), true)
      await local.restart()

      await understood(asked)
    },
    SLOW,
  )
})
