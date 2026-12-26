import { LIVE } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectLine } from '../../web/src/changes/live-line'
import { createTruePage } from '../../web/src/changes/true-page'
import { createCircle } from '../../web/src/flows/circle'
import { createOverheard } from '../../web/src/flows/overheard'
import { createThing } from '../../web/src/flows/thing'
import { PASSWORD } from '../support/circles'
import { linkToPlace } from '../support/confirming'
import { accepts } from '../support/invitations'
import { startsLocally, watchTerminal } from '../support/local'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { deletePost, writes } from '../support/timelines'
import { aChildsPhone } from '../support/true-page'

/** SPEC 28.1 and 28.7, with the real backend and a real connection. Nothing here asks by itself for 10 seconds. */
vi.setConfig({ testTimeout: 60_000 })
const start = startsLocally()
const leaving: (() => void)[] = []

beforeEach(() => {
  watchTerminal()
})
afterEach(() => {
  for (const leave of leaving.splice(0)) leave()
})

/** Appa looks at what Arjun has shared. */
async function appaLooks(live = 'memory') {
  const local = await start({ DATABASE: 'memory', FILES: 'memory', LIVE: live })
  const { arjun, circle } = await arjunStartsACircle(local)
  const appa = local.browser()
  must(await appa('signUp', { name: 'Raman', language: 'ta-IN', email: 'appa@example.com', password: PASSWORD }))
  must(await accepts(appa, await linkToPlace(arjun, circle, appaIn(circle))))
  const id = await writes(arjun, 'News', [circle])
  const [overheard, childsPhone, sockets] = [createOverheard(), aChildsPhone(), [] as WebSocket[]]
  const call = childsPhone.listenIn(overheard.listenIn(appa))
  await vi.waitFor(async () => void must(await appa('seePost', { postId: id })), 5000)
  const page = createTruePage({
    ...{ call, overheard, childsPhone },
    connect: (on) =>
      connectLine(on, () => {
        const headers = { cookie: local.cookiesOf(appa), origin: 'http://localhost:5173' }
        const url = `${local.url().replace(/^http/, 'ws')}/v1${LIVE.path}`
        const socket = new WebSocket(url, { headers } as unknown as string[])
        sockets.push(socket)
        return socket
      }),
  })
  const flows = {
    circle: createCircle({ call, circleId: circle.id, everyMs: 10_000 }),
    thing: createThing(call, { kind: 'post', id: id as never }, 10_000),
  }
  for (const flow of Object.values(flows)) {
    page.join(flow.kept)
    leaving.push(flow.close)
    await flow.open()
  }
  page.inFront(true)
  leaving.push(() => {
    page.inFront(false)
  })
  const shows = () => JSON.stringify(flows.circle.now()).includes(id)
  expect([shows(), flows.thing.now().show]).toEqual([true, 'ready'])
  return { ...{ local, arjun, circle, id, sockets, flows, shows, call } }
}
const isOpen = ({ sockets }: { sockets: WebSocket[] }) => sockets.filter(({ readyState }) => readyState === 1).length

it('what one takes back goes from the open page of another, and what is new comes', async () => {
  const all = await appaLooks()
  const { arjun, circle, id, flows, shows } = all
  await vi.waitFor(() => {
    expect(isOpen(all)).toBe(1)
  }, 5000)
  // Whatever it asked when it began has been answered by then.
  await new Promise((resolve) => setTimeout(resolve, 500))
  const before = performance.now()
  must(await deletePost(arjun, id))
  await vi.waitFor(
    () => {
      expect([shows(), flows.thing.now().show]).toEqual([false, 'gone'])
    },
    { timeout: 2000, interval: 5 },
  )
  process.stderr.write(`From the change to the other page: ${String(Math.round(performance.now() - before))} ms\n`)
  await writes(arjun, 'Something else', [circle])
  await vi.waitFor(() => {
    expect(JSON.stringify(flows.circle.now())).toContain('Something else')
  }, 2000)
})

it('it goes from the older pages that somebody has looked at too, and those before and after it stay', async () => {
  const all = await appaLooks()
  const { arjun, circle, id, flows, shows } = all
  for (let i = 1; i <= 45; i += 1) await writes(arjun, `Number ${String(i)}`, [circle])
  await flows.circle.open()
  while (!shows()) await flows.circle.more()
  const count = () => {
    const now = flows.circle.now()
    return now.show === 'ready' ? now.data.timeline.length : 0
  }
  expect(count()).toBeGreaterThanOrEqual(46)
  const before = count()
  await vi.waitFor(() => {
    expect(isOpen(all)).toBe(1)
  }, 5000)
  must(await deletePost(arjun, id))
  await vi.waitFor(() => {
    expect([shows(), count()]).toEqual([false, before - 1])
  }, 5000)
})

it('signing out ends it, and no other begins', async () => {
  const all = await appaLooks()
  await vi.waitFor(() => {
    expect(isOpen(all)).toBe(1)
  }, 5000)
  must(await all.call('signOut', {}))
  await vi.waitFor(() => {
    expect([isOpen(all), all.flows.circle.now().show]).toEqual([0, 'signed_out'])
  }, 2000)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  expect(all.sockets).toHaveLength(1)
})

it('without live lines the page asks every few seconds, and it goes all the same', async () => {
  const { arjun, id, sockets, shows } = await appaLooks('off')
  must(await deletePost(arjun, id))
  await vi.waitFor(() => {
    expect(shows()).toBe(false)
  }, 9000)
  expect(sockets).toEqual([])
})
