import { LIVE } from '@anvaya/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seeChanges } from '../support/calm'
import { WEB_ORIGIN } from '../support/api'
import { arjunStartsACircle, must } from '../support/people'
import { deletePost, writes } from '../support/timelines'
import { deploysWorkers } from '../support/worker'
import type { Deployed } from '../support/worker'

vi.setConfig({ testTimeout: 60_000 })
const deploy = deploysWorkers()

/** Stands in for the objects at Cloudflare, one for each name. */
function createObjects() {
  const objects = {
    names: [] as string[],
    /** What each was asked, in order. */
    asked: [] as { name: string; request: Request }[],
    isFull: false,
    /** The very same answer has to come out again: a copy of it would have lost its WebSocket. */
    accepted: new Response(null, { status: 200, headers: { 'x-stands-for': '101' } }),
    namespace: {
      idFromName(name: string) {
        objects.names.push(name)
        return name
      },
      get: (name: string) => ({
        fetch: (input: Request | string, init?: RequestInit) => {
          const request = new Request(input, init)
          objects.asked.push({ name, request })
          if (objects.isFull)
            return Promise.reject(new Error('Exceeded allowed duration in Durable Objects free tier.'))
          const isOpening = request.headers.get('upgrade') === 'websocket'
          return Promise.resolve(isOpening ? objects.accepted : new Response(null, { status: 204 }))
        },
      }),
    },
  }
  return objects
}

interface Phone {
  live: Deployed
  cookie: () => string
  connects: (more?: Record<string, string>) => Promise<Response>
}
async function arjunIn(objects: ReturnType<typeof createObjects>) {
  const live = await deploy({ LIVE_LINES: objects.namespace })
  const { arjun, circle } = await arjunStartsACircle(live)
  // His own page hears that the names were fine. That isn't what these tests are about.
  await live.settle()
  objects.asked = []
  const phone: Phone = {
    live,
    cookie: () => live.cookiesOf(arjun),
    connects: (more = {}) => {
      const headers = { upgrade: 'websocket', origin: WEB_ORIGIN, cookie: phone.cookie(), ...more }
      return live.visit(`/api/v1${LIVE.path}`, { headers })
    },
  }
  return { ...phone, arjun, circle }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the live line at Cloudflare', () => {
  it('hands on the open connection as it is, and tells the object nothing that it needn’t know', async () => {
    const objects = createObjects()
    const { connects, cookie, arjun } = await arjunIn(objects)
    expect(await connects()).toBe(objects.accepted)
    const { id } = must(await arjun('seeProfile', {}))
    const [{ name, request } = { name: '', request: new Request(WEB_ORIGIN) }] = objects.asked
    const told = `${name} ${request.url} ${JSON.stringify([...request.headers])}`
    expect(name.length).toBeGreaterThan(20)
    for (const secret of [id, cookie().split('=')[1] ?? 'none', 'cookie']) expect(told).not.toContain(secret)
  })

  it('reaches no object for whoever may not have one', async () => {
    const objects = createObjects()
    const { connects } = await arjunIn(objects)
    expect((await connects({ cookie: '' })).status).toBe(401)
    expect((await connects({ origin: 'https://example.com' })).status).toBe(403)
    expect(objects.asked).toEqual([])
  })

  it('when the free day is used up, everything goes on, and screens are told to ask often', async () => {
    const objects = createObjects()
    const { live, arjun, circle, connects } = await arjunIn(objects)
    objects.isFull = true
    expect((await connects()).status).toBe(501)
    const first = must(await seeChanges(arjun))
    const postId = await writes(arjun, 'News', [circle])
    must(await deletePost(arjun, postId))
    await live.settle()
    expect(must(await seeChanges(arjun, first.next))).toMatchObject({ live: false, askAgainInSeconds: 5 })
    objects.isFull = false
    await live.tick()
    expect(must(await seeChanges(arjun))).toMatchObject({ live: true })
  })

  it('lets a page connect to our own address, also in browsers that don’t count that as "self"', async () => {
    const live = await deploy()
    const policy = (await live.visit('/')).headers.get('content-security-policy') ?? ''
    const connect = policy.split(';').find((rule) => rule.trim().startsWith('connect-src')) ?? ''
    expect(connect.trim().split(' ')).toContain(WEB_ORIGIN.replace(/^https/, 'wss'))
  })
})
