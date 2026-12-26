import type { Output, Turn } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { calmFamily, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { openView, removeChild } from '../support/children'
import { leaveCircle, newPerson, PASSWORD, relativeIn, send, setRole } from '../support/circles'
import { closeAccount } from '../support/closing'
import { asks } from '../support/gatherings'
import { everything } from '../support/housekeeping'
import { seeLetter, sendLetter } from '../support/letters'
import { createMemory, put, seeMemory } from '../support/memories'
import { appaIn, arjunStartsACircle, must, QUESTION } from '../support/people'
import { BAD, block, found, NOT_FOUND, report } from '../support/safety'
import { createPost, seePost } from '../support/timelines'
import { createWorld } from '../support/world'

/** What sending again under the same id may tell, or get round. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const ID = '11111111-1111-4111-8111-111111111111'
const ALREADY = { ok: false, error: 'already_sent' }

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

interface Thing {
  id: string
  kind: 'post' | 'memory' | 'letter' | 'turn'
}
interface Way {
  sends: (call: Call, text: string, forHer?: boolean) => Promise<Result<unknown>>
  sees: (id: string) => Promise<Result<unknown>>
  thingIn: (made: never) => Thing
}
const forHer = (is: boolean) => (is ? { forChildId: family.childId } : {})
const WAYS: Record<string, Way> = {
  'a post': {
    sends: (call, text, isForHer = false) =>
      createPost(call, { text, circleIds: [family.circle.id], sendId: ID, ...forHer(isForHer) }),
    sees: (id) => seePost(family.meera.call, id),
    thingIn: ({ id }: { id: string }) => ({ id, kind: 'post' }),
  },
  'a memory': {
    sends: (call, title) => createMemory(call, { title, circleIds: [family.circle.id], sendId: ID }),
    sees: (id) => seeMemory(family.meera.call, id),
    thingIn: ({ id }: { id: string }) => ({ id, kind: 'memory' }),
  },
  'a letter': {
    sends: (call, text, isForHer = false) =>
      sendLetter(call, family.circle, { to: 'everyone', text, ...{ sendId: ID }, ...forHer(isForHer) }),
    sees: (id) => seeLetter(family.meera.call, id),
    thingIn: ({ id }: { id: string }) => ({ id, kind: 'letter' }),
  },
  'a question': {
    sends: (call, text, isForHer = false) =>
      asks(call, family.circle, family.arjun, text, { sendId: ID, ...forHer(isForHer) }),
    sees: (id) => family.meera.call('seeThread', { threadId: id }),
    thingIn: ({ thread }: { thread: { id: string; turns: Turn[] } }) => ({
      id: thread.turns[0]?.id ?? '',
      kind: 'turn',
    }),
  },
}
const KINDS = Object.keys(WAYS)
const wayOf = (what: string) => {
  const way = WAYS[what]
  if (!way) throw new Error(what)
  return way
}
/** What came back, without what is only about the way to it. */
const itself = (made: unknown) => (typeof made === 'object' && made && 'thread' in made ? made.thread : made)
const idOf = (made: unknown) => (itself(made) as { id: string }).id

describe.each(KINDS)('%s sent again', (what) => {
  const { sends, sees, thingIn } = wayOf(what)

  it.each<[string, string, (thing: Thing) => Promise<unknown>]>([
    ['while it is held', BAD, () => Promise.resolve()],
    ['after somebody reported it', 'Mangoes', (thing) => report(family.arjun.call, thing)],
    ['after its sender was blocked', 'Mangoes', () => block(family.arjun.call, family.meera)],
    ['after its reader left', 'Mangoes', () => leaveCircle(family.arjun.call, family.circle)],
  ])('%s: says no more than looking at it, and does nothing', async (when, text, happens) => {
    const { world, meera, appa, circle } = family
    const first = must(await sends(meera.call, text))
    await world.settle()
    await waitIsOver(world)
    if (what !== 'a question' || !when.includes('left'))
      must((await setRole(meera.call, circle, appa.id, 'core')) as never)
    must(((await happens(thingIn(first as never))) ?? { ok: true, data: {} }) as Result<unknown>)
    await world.settle()
    const looked = await sees(idOf(first))
    const [before, his] = [await everything(world), await found(appa.call, circle)]
    const hears = await watches(appa.call)
    const again = await sends(meera.call, text)
    await world.settle()
    expect(again.ok ? { ok: true, data: itself(again.data) } : again).toEqual(looked)
    expect(await everything(world)).toEqual(before)
    expect(await found(appa.call, circle)).toBe(his)
    expect(await hears()).toMatchObject({ startAnew: false, gone: [], hasNew: false })
  })

  it('by somebody else in the circle is their own thing, and tells nothing of the first', async () => {
    const { world, meera, appa } = family
    const first = must(await sends(meera.call, 'Mangoes'))
    await world.settle()
    const other = must(await sends(appa.call, 'Mangoes'))
    expect(idOf(other)).not.toBe(idOf(first))
    // The first one is still what she gets.
    expect(idOf(must(await sends(meera.call, 'Mangoes')))).toBe(idOf(first))
  })
})

describe('what is for a child', () => {
  it.each(KINDS.filter((what) => what !== 'a memory'))(
    '%s: neither the wait nor the child can be changed',
    async (what) => {
      const { world, arjun, meera, childId, circle } = family
      const { sends } = wayOf(what)
      const first = must(await sends(meera.call, 'She walks', true))
      await world.settle()
      // The same words, now for nobody, would be there at once.
      expect(await sends(meera.call, 'She walks')).toEqual(ALREADY)
      expect(await found(arjun.call, circle)).not.toContain('She walks')
      must(await removeChild(meera.call, childId))
      const again = await sends(meera.call, 'She walks', true)
      if (again.ok) expect(idOf(again.data)).toBe(idOf(first))
      expect(JSON.stringify(again)).not.toContain('Kuttima')
      await world.settle()
      expect((await world.db.query('select 1 from sent_once')).rows).toHaveLength(1)
    },
  )

  it('a phone in a child’s hand gets nothing back', async () => {
    const { meera, childId } = family
    must(await createPost(meera.call, { text: 'Mangoes', circleIds: [], sendId: ID }))
    must(await openView(meera.call, childId))
    expect(await createPost(meera.call, { text: 'Mangoes', circleIds: [], sendId: ID })).toEqual({
      ok: false,
      error: 'child_view_open',
    })
  })
})

it('a new account under the same email knows nothing of what the first one sent', async () => {
  const { world, circle } = family
  const paati = await relativeIn(world, circle, 'Kamala')
  const input = { text: 'Mangoes', circleIds: [circle.id], sendId: ID }
  const { id } = must(await createPost(paati.call, input))
  must(await closeAccount(paati.call, { password: PASSWORD }))
  expect((await world.db.query('select 1 from sent_once')).rows).toEqual([])
  const { call } = await newPerson(world, 'Kamala')
  expect(await createPost(call, input)).toMatchObject({ ok: false })
  expect(must(await createPost(call, { ...input, circleIds: [] })).id).not.toBe(id)
})

it('something that was put into a memory comes back only as far as she may still see it', async () => {
  const { world, arjun, meera, circle } = family
  const { id } = must(await createPost(arjun.call, { text: 'My mangoes', circleIds: [circle.id] }))
  await world.settle()
  const gathers = () => createMemory(meera.call, { title: 'Summer', things: [put('post', id)], sendId: ID })
  must(await gathers())
  must(await arjun.call('unsharePost', { postId: id, circleId: circle.id }))
  await world.settle()
  expect(JSON.stringify(must(await gathers()))).not.toContain('My mangoes')
})

describe('a private link that comes back', () => {
  async function byLink() {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
    const tellerId = appaIn(circle)
    const input = { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: true, sendId: ID }
    const again = () => send<Output<'ask'>>(meera.call, 'ask', input)
    const first = must(await again())
    await world.settle()
    return { world, arjun, meera, circle, first, again }
  }
  type Family = Awaited<ReturnType<typeof byLink>>
  it.each<[string, (family: Family) => Promise<Result<unknown>>]>([
    ['its maker no longer runs the circle', ({ arjun, circle, meera }) => setRole(arjun, circle, meera.id, 'member')],
    ['it was cancelled', ({ meera, first }) => meera.call('cancelLink', { threadId: first.thread.id })],
    ['its maker left', ({ meera, circle }) => leaveCircle(meera.call, circle)],
  ])('opens nothing when %s', async (why, happens) => {
    const it = await byLink()
    must(await happens(it))
    const before = (await it.world.db.query('select * from link order by id')).rows
    const again = await it.again()
    if (why === 'its maker left') expect(again).toEqual(NOT_FOUND)
    for (const url of [it.first.linkUrl, ...(again.ok ? [again.data.linkUrl] : [])]) {
      const opened = await it.world.browser(url)('seeQuestion', {})
      expect(opened).toMatchObject({ ok: false, error: 'link_unusable' })
    }
    expect((await it.world.db.query('select * from link order by id')).rows).toEqual(before)
  })
})
