import { expect, it, vi } from 'vitest'
import type { PersonId } from '@anvaya/shared'
import { createChild, removeChild } from '../support/children'
import { relativeIn, startAlone } from '../support/circles'
import {
  addSide,
  ASKED_DAILY_MAX,
  asks,
  gatheredFamily,
  handOver,
  says,
  seeGathering,
  waitedFor,
  wordsIn,
} from '../support/gatherings'
import { daysPass } from '../support/housekeeping'
import { appaAnswers, arjunAsksAppa, ask, must, QUESTION } from '../support/people'
import { BAD, block, NOT_FOUND, safeFamily, unblock } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { recordsFor } from '../support/sounds'
import { joins } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const refused = (error: string) => ({ ok: false, error })
const ILL = 'Who taught you to swim?'

const asksAppa = async ({ arjun, appa, circle }: SafeFamily) =>
  must(await asks(arjun.call, circle, appa, ILL)).thread.id

it('a further question is heard by the two of them only, until its own story can be heard', async () => {
  const { arjun, meera, paati, circle, threadId } = await gatheredFamily()
  const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
  const { thread } = must(await asks(arjun.call, circle, paati, 'And what did you wear?', { gatheringId }))
  must(await addSide(meera.call, threadId, 'I have the photo!'))
  expect(await waitedFor(arjun.call, circle, threadId)).toEqual(['Kamala'])
  expect(await waitedFor(paati.call, circle, threadId)).toEqual(['Kamala'])
  expect(await waitedFor(meera.call, circle, threadId)).toEqual([])
  expect(await wordsIn(meera.call, threadId)).not.toContain('And what did you wear?')
  expect(must(await arjun.call('seeThread', { threadId: thread.id }))).not.toHaveProperty('sideOf')

  const { id: turnId } = await says(paati.call, thread.id, 'My blue sari.')
  must(await arjun.call('confirmSpeaker', { turnId }))
  expect(await waitedFor(arjun.call, circle, threadId)).toEqual([])
  // In the order they were begun: the answer came last, and stands beside its question.
  expect((await wordsIn(meera.call, threadId)).slice(2)).toEqual([
    'And what did you wear?',
    'My blue sari.',
    'I have the photo!',
  ])
})

it('only whoever asked can ask further in there, and only in the same circle', async () => {
  const { world, arjun, meera, appa, paati, circle, threadId } = await gatheredFamily()
  const { id: gatheringId } = must(await seeGathering(meera.call, threadId))
  for (const { call } of [meera, appa]) {
    expect(await asks(call, circle, paati, 'And you?', { gatheringId })).toEqual(NOT_FOUND)
  }
  expect(await asks(arjun.call, circle, paati, 'And you?', { gatheringId: crypto.randomUUID() })).toEqual(NOT_FOUND)
  const other = must(await startAlone(arjun.call, 'Cousins'))
  await joins(world, other, paati)
  expect(await asks(arjun.call, other, paati, 'And you?', { gatheringId })).toEqual(NOT_FOUND)
  const both = { gatheringId, startedFrom: threadId }
  expect(await asks(arjun.call, circle, paati, 'And you?', both)).toEqual(refused('invalid_request'))
  expect(must(await seeGathering(arjun.call, threadId)).threads).toHaveLength(1)
})

it('somebody else can be asked instead, and a story from the first is still welcome', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  const first = await asksAppa(family)
  await says(arjun.call, first, 'I heard that you are ill, Appa.')
  const { thread } = must(await handOver(arjun.call, first, meera))
  expect(thread).toMatchObject({ askedBy: { name: 'Arjun' }, teller: { name: 'Meera' } })
  expect(thread.turns).toMatchObject([{ kind: 'question', text: ILL }])
  expect(thread.id).not.toBe(first)
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Meera'])
  expect(await waitedFor(appa.call, circle, first)).toEqual([])
  // What was only for Appa stays so.
  expect(await meera.call('seeThread', { threadId: first })).toEqual(NOT_FOUND)
  expect(await wordsIn(meera.call, thread.id)).toEqual([ILL])

  await says(meera.call, thread.id, 'The boys next door.')
  await says(appa.call, first, 'Nobody. I fell in.')
  await world.settle()
  expect(await wordsIn(arjun.call, first)).toEqual([
    ILL,
    'I heard that you are ill, Appa.',
    'Nobody. I fell in.',
    ILL,
    'The boys next door.',
  ])
})

it('asked twice for the same person it is one question, and there is only one other person', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  const paati = await relativeIn(world, circle, 'Kamala')
  const first = await asksAppa(family)
  const { thread } = must(await handOver(arjun.call, first, meera))
  expect(must(await handOver(arjun.call, first, meera)).thread.id).toBe(thread.id)
  expect(await handOver(arjun.call, first, paati)).toEqual(refused('not_waiting'))
  // Meera can't either.
  const both = await Promise.all([paati, family.appa].map((one) => handOver(arjun.call, thread.id, one)))
  expect(both.filter(({ ok }) => ok)).toHaveLength(1)
  expect(both.filter(({ ok }) => !ok)).toEqual([refused('not_waiting')])
})

it('only whoever asked can hand a question over, to somebody else in the circle, while it waits', async () => {
  const family = await safeFamily()
  const { arjun, meera, appa } = family
  const first = await asksAppa(family)
  for (const { call } of [meera, appa]) expect(await handOver(call, first, meera)).toEqual(NOT_FOUND)
  for (const id of [appa.id, arjun.id, crypto.randomUUID() as PersonId]) {
    expect(await handOver(arjun.call, first, { id })).toEqual(refused('invalid_request'))
  }
  must(await block(arjun.call, meera))
  expect(await handOver(arjun.call, first, meera)).toEqual(refused('you_blocked_them'))
  must(await unblock(arjun.call, meera))
  await says(appa.call, first, 'My uncle.')
  expect(await handOver(arjun.call, first, meera)).toEqual(refused('not_waiting'))
})

it('a side was never asked for, so it can’t be handed over', async () => {
  const { arjun, meera, paati, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  expect(await handOver(arjun.call, side.threadId, meera)).toEqual(refused('not_waiting'))
})

it('handing over never tells that a story is held', async () => {
  const family = await safeFamily()
  const { arjun, meera, appa, circle } = family
  const first = await asksAppa(family)
  await says(appa.call, first, `Words ${BAD}`)
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Raman'])
  must(await handOver(arjun.call, first, meera))
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Meera'])
})

it('a spoken question goes along with its voice, and with the name of the child', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  const child = must(await createChild(arjun.call, circle))
  const question = { kind: 'audio', audioId: await recordsFor(world, arjun.call, { minutes: 0.1 }) }
  const spoken = { question, forChildId: child.id }
  const first = must(await asks(arjun.call, circle, appa, '', spoken)).thread.id
  const { turns } = must(await handOver(arjun.call, first, meera)).thread
  expect(turns).toMatchObject([{ kind: 'question', hasAudio: true, forChild: { name: child.name } }])
  must(await meera.call('play', { turnId: turns[0]?.id ?? '' }))

  const next = must(await asks(arjun.call, circle, meera, 'Was it cold?', { forChildId: child.id })).thread.id
  must(await removeChild(arjun.call, child.id))
  expect(must(await handOver(arjun.call, next, appa)).thread.turns[0]).not.toHaveProperty('forChild')
})

it('somebody without an account gets a private link of their own, and the first one still works', async () => {
  const world = await createWorld()
  const { arjun, circle, thread, linkUrl } = await arjunAsksAppa(world)
  const { rows } = await world.db.query<{ id: PersonId }>(
    `with elder as (insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from elder returning person_id as id`,
    [circle.id],
  )
  const amma = { id: rows[0]?.id ?? ('' as PersonId) }
  const lost = must(await handOver(arjun, thread.id, amma, true))
  expect(lost.expiresAt).not.toBeNull()
  const again = must(await handOver(arjun, thread.id, amma, true))
  expect(again.thread.id).toBe(lost.thread.id)
  expect(await world.browser(lost.linkUrl)('seeQuestion', {})).toEqual(refused('link_unusable'))
  const theirs = must(await world.browser(again.linkUrl)('seeQuestion', {}))
  expect(theirs).toMatchObject({ threadId: lost.thread.id, question: QUESTION.text })
  await appaAnswers(world, again.linkUrl)
  await appaAnswers(world, linkUrl)
  await world.settle()
  const { threads, waitingFor } = must(await seeGathering(arjun, thread.id))
  expect(threads.map(({ turns }) => turns.map(({ kind }) => kind))).toEqual([
    ['question', 'story'],
    ['question', 'story'],
  ])
  expect(waitingFor).toEqual([])
})

it('nobody goes from one to the next all day: a few askings in one gathering, and then tomorrow', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  let threadId: string = await asksAppa(family)
  const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
  const further = () => asks(arjun.call, circle, appa, 'And what else?', { gatheringId })
  for (let i = 0; i < ASKED_DAILY_MAX - 1; i += 1) {
    threadId = must(await handOver(arjun.call, threadId, i % 2 ? appa : meera)).thread.id
  }
  must(await further())
  const next = () => handOver(arjun.call, threadId, meera)
  expect([await next(), await further()]).toEqual([refused('too_many_tries'), refused('too_many_tries')])
  // Something else can still be asked.
  must(await ask(arjun.call, { circleId: circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }))
  await daysPass(world, 1)
  must(await next())
})
