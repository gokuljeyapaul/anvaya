import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  calmFamily,
  drops,
  hearsWhenAnyChildGoes,
  minutesUntil,
  NOTHING,
  WAIT,
  waitIsOver,
  watches,
} from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { createChild, removeChild } from '../support/children'
import { relativeIn } from '../support/circles'
import { asks, seeThread, tells } from '../support/conversations'
import { minutesPass } from '../support/letter-drafts'
import { createMemory, put, seeMemory, seeMemorySharing } from '../support/memories'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { found, holdBack, NOT_FOUND, report } from '../support/safety'
import { createWorld } from '../support/world'

/** SPEC 27.2: a question that somebody asks for their child waits like everything else that is for one. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: CalmFamily
const SALT = 'Why is the sea salty?'
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const asksForHer = () => asks(family.meera, family.circle, family.arjun, SALT, family.childId)
const says = (text: string) => ({ kind: 'text', text }) as const
const emailsWith = (words: string) => family.world.email.sent.filter(({ text }) => text.includes(words))

it('waits ten minutes before whoever is asked can know of it, and only who asked sees until when', async () => {
  const { world, arjun, meera, circle } = family
  const before = await found(arjun.call, circle)
  const hears = await watches(arjun.call)
  const thread = await asksForHer()
  await world.settle()
  await world.tick()

  expect(minutesUntil(thread.turns[0]?.opensAt)).toBeGreaterThan(WAIT - 1)
  expect(minutesUntil(must(await seeThread(meera.call, thread)).turns[0]?.opensAt)).toBeLessThanOrEqual(WAIT + 0.1)
  const [card] = must(await meera.call('seeThreads', { circleId: circle.id })).items
  expect(minutesUntil(card?.opensAt)).toBeGreaterThan(WAIT - 1)

  await minutesPass(world, WAIT - 1)
  await world.tick()
  expect(await found(arjun.call, circle)).toBe(before)
  expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
  expect(must(await arjun.call('seeNews', {})).items).toEqual([])
  expect(await hears()).toMatchObject(NOTHING)
  expect(emailsWith(thread.id)).toEqual([])
  // Not even by its id, which nobody gave them.
  expect(await arjun.call('reply', { threadId: thread.id, said: says('Because of the rocks') })).toEqual(NOT_FOUND)
  expect(await report(arjun.call, { kind: 'turn', id: thread.turns[0]?.id ?? '' })).toEqual(NOT_FOUND)

  await waitIsOver(world)
  const [question] = must(await seeThread(arjun.call, thread)).turns
  expect(question).toMatchObject({ text: SALT, forChild: { name: 'Kuttima' } })
  expect(question).not.toHaveProperty('opensAt')
  expect(must(await seeThread(meera.call, thread)).turns[0]).not.toHaveProperty('opensAt')
  expect(must(await arjun.call('seeNews', {})).items).toMatchObject([{ threadId: thread.id }])
  expect(await hears()).toMatchObject({ gone: [], hasNew: true })
  expect(emailsWith(thread.id)).toHaveLength(1)
  await world.tick()
  expect(emailsWith(thread.id)).toHaveLength(1)
  expect(await hears()).toMatchObject(NOTHING)
})

it('arrives when it opens, and not when it was asked, so nobody misses it', async () => {
  const { world, arjun, meera, circle } = family
  const thread = await asksForHer()
  await world.settle()
  await minutesPass(world, WAIT - 1)
  // Asked later, and there at once.
  const other = await asks(meera, circle, arjun, 'How are you?')
  await world.settle()
  must(await arjun.call('markHeard', { threadId: other.id, turnId: other.turns[0]?.id ?? '' }))
  await waitIsOver(world)
  const { items } = must(await arjun.call('seeThreads', { circleId: circle.id }))
  expect(items.map(({ id }) => id)).toEqual([thread.id, other.id])
  expect(must(await arjun.call('seeNews', {})).items.map(({ threadId }) => threadId)).toEqual([thread.id])
})

it('any other question is there at once', async () => {
  const { world, arjun, meera, circle } = family
  const thread = await asks(meera, circle, arjun, SALT)
  await world.settle()
  expect(thread.turns[0]).not.toHaveProperty('opensAt')
  must(await seeThread(arjun.call, thread))
})

it('can be stopped while it waits, by who asked and nobody else, and leaves no trace', async () => {
  const { world, arjun, meera, circle } = family
  const before = await found(arjun.call, circle)
  const hears = await watches(arjun.call)
  const thread = await asksForHer()
  await world.settle()
  const turnId = thread.turns[0]?.id ?? ''
  expect(await arjun.call('deleteTurn', { turnId })).toEqual(NOT_FOUND)
  must(await meera.call('deleteTurn', { turnId }))
  expect(await seeThread(meera.call, thread)).toEqual(NOT_FOUND)
  await waitIsOver(world)
  expect(await found(arjun.call, circle)).toBe(before)
  expect(await hears()).toMatchObject(NOTHING)
  expect((await world.db.query('select 1 from thread')).rows).toEqual([])
})

it('can’t be stopped any more once it has opened', async () => {
  const { world, arjun, meera } = family
  const thread = await asksForHer()
  await waitIsOver(world)
  expect(await meera.call('deleteTurn', { turnId: thread.turns[0]?.id ?? '' })).toEqual(NOT_FOUND)
  must(await seeThread(arjun.call, thread))
})

it('nothing more can be said there until it has opened', async () => {
  const { world, arjun, meera } = family
  const thread = await asksForHer()
  await world.settle()
  const more = { threadId: thread.id, said: says('She really wants to know') }
  expect(await meera.call('reply', more)).toEqual({ ok: false, error: 'still_working' })
  await waitIsOver(world)
  must(await meera.call('reply', more))
  await tells(arjun, meera, thread)
})

it('the check and the wait end in any order, and neither opens it for the other', async () => {
  const { world, arjun } = family
  const letGo = holdBack(family)
  const thread = await asksForHer()
  await minutesPass(world, WAIT + 1)
  expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
  expect(emailsWith(thread.id)).toEqual([])
  letGo()
  await world.settle()
  must(await seeThread(arjun.call, thread))
  await world.tick()
  expect(emailsWith(thread.id)).toHaveLength(1)
})

it('never opens once who asked has left the circle', async () => {
  const { world, arjun, meera, circle } = family
  const thread = await asksForHer()
  await world.settle()
  must(await arjun.call('removeMember', { circleId: circle.id, personId: meera.id }))
  await waitIsOver(world)
  expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
  expect((await world.db.query('select 1 from thread')).rows).toEqual([])
})

it('goes on waiting without the nickname when the profile goes', async () => {
  const { world, arjun, meera, childId } = family
  const thread = await asksForHer()
  await world.settle()
  const hears = await watches(arjun.call)
  const usual = await hearsWhenAnyChildGoes(family, hears)
  must(await removeChild(meera.call, childId))
  expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
  expect(await hears()).toMatchObject(usual)
  await waitIsOver(world)
  expect(must(await seeThread(arjun.call, thread)).turns[0]).not.toHaveProperty('forChild')
})

it('a private link opens nothing until then, and can be cancelled before', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const child = must(await createChild(arjun, circle))
  world.change({ shareWaitMinutes: WAIT })
  const input = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
  const [first, second] = [
    must(await ask(arjun, { ...input, forChildId: child.id })),
    must(await ask(arjun, { ...input, forChildId: child.id })),
  ]
  await world.settle()
  // As with one that is unknown, so the link itself says nothing.
  const unknown = await world.browser(first.linkUrl.replace(/#.*/, `#${'x'.repeat(43)}`))('seeQuestion', {})
  for (const { linkUrl } of [first, second]) {
    expect(await world.browser(linkUrl)('seeQuestion', {})).toEqual(unknown)
    const upload = await world.browser(linkUrl)('startAnswerUpload', { contentType: 'audio/webm', bytes: 1000 })
    expect(upload).toMatchObject({ ok: false })
  }
  must(await arjun('cancelLink', { threadId: second.thread.id }))
  await waitIsOver(world)
  expect(must(await world.browser(first.linkUrl)('seeQuestion', {}))).toMatchObject({ forChild: { name: 'Kuttima' } })
  expect(await world.browser(second.linkUrl)('seeQuestion', {})).toEqual(unknown)
  expect(world.problems).toEqual([])
})

it('a memory that holds one is for a child too', async () => {
  const { world, arjun, meera, circle } = family
  const thread = await asksForHer()
  await waitIsOver(world)
  const things = [put('turn', thread.turns[0]?.id ?? '')]
  const memory = must(await createMemory(meera.call, { title: 'What she asks', things }))
  expect(must(await seeMemorySharing(meera.call, memory.id, circle)).hasChild).toBe(true)
  const shared = must(await createMemory(meera.call, { title: 'All she asks', things, circleIds: [circle.id] }))
  await world.settle()
  expect(await seeMemory(arjun.call, shared.id)).toEqual(NOT_FOUND)
})

it('a circle hears it with its story, and nobody was told before', async () => {
  const { world, arjun, meera, circle } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  const hears = await watches(kavya.call)
  const thread = await asksForHer()
  await waitIsOver(world)
  expect(drops(await hears(), thread.id)).toBe(false)
  expect(await seeThread(kavya.call, thread)).toEqual(NOT_FOUND)
  await tells(arjun, meera, thread)
  await world.settle()
  expect(must(await seeThread(kavya.call, thread)).turns[0]).toMatchObject({ forChild: { name: 'Kuttima' } })
})
