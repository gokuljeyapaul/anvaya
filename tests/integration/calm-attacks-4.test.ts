import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { calmFamily, drops, minutesUntil, NOTHING, WAIT, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { closeAccount } from '../support/closing'
import { leaveCircle, PASSWORD, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import {
  addSaid,
  addSide,
  asks,
  handOver,
  leaveGathering,
  says,
  seeGathering,
  seeSideHint,
  waitedFor,
  wordsIn,
} from '../support/gatherings'
import { minutesPass } from '../support/letter-drafts'
import { must } from '../support/people'
import { found, NOT_FOUND } from '../support/safety'
import { recordsFor } from '../support/sounds'

/** SPEC 27 where it meets stage 26: what waits or goes, in a gathering that others have open. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const SALT = 'Why is the sea salty?'
let family: CalmFamily
let paati: Someone
beforeEach(async () => {
  family = await calmFamily()
  paati = await relativeIn(family.world, family.circle, 'Kamala')
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

/** All that somebody can come across, with the gathering that they have open. */
const everything = async (call: Call, threadId: string) => [
  await found(call, family.circle),
  JSON.stringify(await seeGathering(call, threadId)),
  JSON.stringify(must(await call('seeNews', {}))),
]
/** Meera asked Arjun, he told it aloud, and the whole circle can hear it. */
async function told() {
  const { world, arjun, meera, circle } = family
  const { id: threadId } = must(await asks(meera.call, circle, arjun, 'Where did you swim?')).thread
  const said = { kind: 'audio', audioId: await recordsFor(world, arjun.call, { minutes: 1 }) } as never
  const { id: storyId } = must(await arjun.call('reply', { threadId: threadId, said }))
  must(await meera.call('confirmSpeaker', { turnId: storyId }))
  await world.settle()
  return { threadId, storyId }
}
async function sideAloud({ call }: Someone, threadId: string) {
  const said = { kind: 'audio', audioId: await recordsFor(family.world, call, { minutes: 1 }) } as never
  const side = must(await addSaid(call, threadId, said))
  await family.world.settle()
  return side
}
const linkTo = async (call: Call, turnId: string) => must(await call('play', { turnId: turnId })).url
const works = async (url: string) => (await family.world.files.open(url)) !== null
const deletes = async ({ call }: Someone, turnId: string) => {
  must(await call('deleteTurn', { turnId: turnId }))
  await family.world.settle()
}

describe('while a question for a child waits', () => {
  it.each(['further on', 'a new story that starts from it'])(
    'nobody can tell, nor once it was stopped: %s',
    async (how) => {
      const { world, arjun, meera, appa, circle, childId } = family
      const { threadId } = await told()
      const { id: gatheringId } = must(await seeGathering(meera.call, threadId))
      const others = [arjun, appa, paati]
      const before = await Promise.all(others.map(({ call }) => everything(call, threadId)))
      const screens = await Promise.all(others.map(({ call }) => watches(call)))
      const where = how === 'further on' ? { gatheringId } : { startedFrom: threadId }
      const { thread } = must(await asks(meera.call, circle, arjun, SALT, { forChildId: childId, ...where }))
      const nothingIsSeen = async (seenAs = (text: string) => text) => {
        await world.settle()
        await world.tick()
        for (const [at, { call }] of others.entries()) {
          expect((await everything(call, threadId)).map(seenAs)).toEqual(before[at]?.map(seenAs))
          expect(await screens[at]?.()).toMatchObject(NOTHING)
          expect(await seeGathering(call, thread.id)).toEqual(NOT_FOUND)
          expect(await addSide(call, thread.id, 'I know why')).toEqual(NOT_FOUND)
          expect(await seeSideHint(call, thread.id, 'I know why')).toEqual(NOT_FOUND)
          expect(await leaveGathering(call, thread.id)).toEqual(NOT_FOUND)
          expect(await handOver(call, thread.id, paati)).toEqual(NOT_FOUND)
        }
      }
      await nothingIsSeen()
      // Whoever asked can't open it to the circle by telling something there.
      expect(await addSide(meera.call, thread.id, 'I know why')).toMatchObject({ ok: false })
      await deletes(meera, thread.turns[0]?.id ?? '')
      await nothingIsSeen()
      await waitIsOver(world)
      // The test world lets time pass by moving every time back.
      await nothingIsSeen((text) => text.replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'then'))
    },
  )

  it('the first can be stopped after it was put to somebody else, who still gets it in their own time', async () => {
    const { world, arjun, meera, circle, childId } = family
    const { thread } = must(await asks(meera.call, circle, arjun, SALT, { forChildId: childId }))
    await minutesPass(world, WAIT / 2)
    const second = must(await handOver(meera.call, thread.id, paati)).thread
    expect(minutesUntil(second.turns[0]?.opensAt)).toBeGreaterThan(WAIT - 1)
    const his = await watches(arjun.call)
    await deletes(meera, thread.turns[0]?.id ?? '')
    await minutesPass(world, WAIT / 2 + 1)
    await world.tick()
    expect(await seeGathering(arjun.call, thread.id)).toEqual(NOT_FOUND)
    expect(await seeGathering(paati.call, second.id)).toEqual(NOT_FOUND)
    expect(await his()).toMatchObject(NOTHING)
    await waitIsOver(world)
    expect(await waitedFor(paati.call, circle, second.id)).toEqual(['Kamala'])
    expect(await his()).toMatchObject(NOTHING)
    expect(await seeGathering(arjun.call, second.id)).toEqual(NOT_FOUND)
  })

  it('the same question asked aloud goes on playing for the first when the second is stopped', async () => {
    const { world, arjun, meera, circle, childId } = family
    const question = { kind: 'audio', audioId: await recordsFor(world, meera.call, { minutes: 1 }) }
    const { thread } = must(await asks(meera.call, circle, arjun, '', { question, forChildId: childId }))
    await waitIsOver(world)
    const turnId = thread.turns[0]?.id ?? ''
    const his = await watches(arjun.call)
    const second = must(await handOver(meera.call, thread.id, paati)).thread
    await world.settle()
    await deletes(meera, second.turns[0]?.id ?? '')
    expect(await his()).toMatchObject(NOTHING)
    expect(await works(await linkTo(arjun.call, turnId))).toBe(true)
  })

  it('it goes without a trace when whoever asked leaves, and what was told there stays', async () => {
    const { world, arjun, meera, appa, circle, childId } = family
    const { threadId } = await told()
    const { id: gatheringId } = must(await seeGathering(meera.call, threadId))
    const { thread } = must(await asks(meera.call, circle, arjun, SALT, { forChildId: childId, gatheringId }))
    must(await handOver(meera.call, thread.id, paati))
    await world.settle()
    must(await leaveCircle(meera.call, circle))
    await waitIsOver(world)
    expect(await seeGathering(paati.call, thread.id)).toEqual(NOT_FOUND)
    const { threads, waitingFor } = must(await seeGathering(appa.call, threadId))
    expect(threads.map(({ id }) => id)).toEqual([threadId])
    expect(waitingFor).toEqual([])
    expect(JSON.stringify(await everything(appa.call, threadId))).not.toContain('salty')
  })
})

it('a story and a side wait for nobody’s ten minutes, also under a question for a child', async () => {
  const { world, arjun, meera, appa, circle, childId } = family
  const { thread } = must(await asks(meera.call, circle, arjun, SALT, { forChildId: childId }))
  await waitIsOver(world)
  const { id: storyId } = await says(arjun.call, thread.id, 'The rocks')
  must(await meera.call('confirmSpeaker', { turnId: storyId }))
  const side = must(await addSide(paati.call, thread.id, 'The fish'))
  await world.settle()
  expect(side).not.toHaveProperty('opensAt')
  expect(await wordsIn(appa.call, thread.id)).toEqual([SALT, 'The rocks', 'The fish'])
})

describe('what is taken back while others have it open', () => {
  it('takes the question along, with every link, when nothing else was told', async () => {
    const { arjun, appa } = family
    const { threadId, storyId } = await told()
    const { id: replyId } = must(
      await arjun.call('reply', { threadId: threadId, said: { kind: 'text', text: 'Every day' } }),
    )
    await family.world.settle()
    const screen = await watches(appa.call)
    const link = await linkTo(appa.call, storyId)
    expect(await works(link)).toBe(true)
    await deletes(arjun, storyId)
    const changes = await screen()
    for (const id of [threadId, storyId]) expect(drops(changes, id)).toBe(true)
    expect(await works(link)).toBe(false)
    expect(await seeGathering(appa.call, threadId)).toEqual(NOT_FOUND)
    expect(changes.gone.some(({ id }) => id === replyId)).toBe(false)
  })

  it('is only that one side, and what was added to it stays, with its place and its links', async () => {
    const { appa } = family
    const { threadId, storyId } = await told()
    const his = await sideAloud(paati, threadId)
    const beside = await sideAloud(appa, his.threadId)
    const { call } = family.arjun
    const [gone, stays, first] = [
      await linkTo(call, his.id),
      await linkTo(call, beside.id),
      await linkTo(appa.call, storyId),
    ]
    const screen = await watches(call)
    await deletes(paati, his.id)
    const changes = await screen()
    expect(changes.startAnew).toBe(false)
    expect(changes.gone.map(({ id }) => id).toSorted()).toEqual([his.id, his.threadId].toSorted())
    expect(await Promise.all([gone, stays, first].map(works))).toEqual([false, true, true])
    const { threads } = must(await seeGathering(call, threadId))
    expect(threads.map(({ id, sideOf }) => [id, sideOf ?? null])).toEqual([
      [threadId, null],
      [beside.threadId, threadId],
    ])
  })

  it.each(['the side', 'the first story'])(
    'goes everywhere, once the side is a story of its own: %s last',
    async (last) => {
      const { world, arjun, appa } = family
      const { threadId, storyId } = await told()
      const side = await sideAloud(paati, threadId)
      must(await leaveGathering(paati.call, side.threadId))
      await world.settle()
      const all = [
        { who: arjun, turnId: storyId, threadId },
        { who: paati, turnId: side.id, threadId: side.threadId },
      ]
      const order = last === 'the side' ? all : all.toReversed()
      for (const { who, turnId, threadId: thread } of order) {
        const screen = await watches(appa.call)
        const link = await linkTo(appa.call, turnId)
        const heard = await Promise.all(
          [threadId, side.threadId].map(async (id) => (await seeGathering(appa.call, id)).ok),
        )
        await deletes(who, turnId)
        const changes = await screen()
        expect(drops(changes, turnId)).toBe(true)
        expect(await works(link)).toBe(false)
        for (const [at, id] of [threadId, side.threadId].entries()) {
          const isThere = (await seeGathering(appa.call, id)).ok
          if (heard[at]) expect([id, drops(changes, id)]).toEqual([id, !isThere])
        }
        expect(JSON.stringify(await everything(appa.call, threadId))).not.toContain(turnId)
        expect(JSON.stringify(await everything(appa.call, side.threadId))).not.toContain(
          thread === threadId ? storyId : side.id,
        )
      }
      expect(await seeGathering(appa.call, threadId)).toEqual(NOT_FOUND)
    },
  )

  it('takes the question along when a side of a side that left was the last that was told', async () => {
    const { arjun, appa, meera } = family
    const { threadId, storyId } = await told()
    const side = await sideAloud(paati, threadId)
    must(await leaveGathering(paati.call, side.threadId))
    const beside = await sideAloud(appa, side.threadId)
    await deletes(arjun, storyId)
    await deletes(paati, side.id)
    const { call } = paati
    expect(await wordsIn(call, threadId)).toEqual(['Where did you swim?'])
    const screen = await watches(call)
    await deletes(appa, beside.id)
    const changes = await screen()
    for (const id of [threadId, beside.id, beside.threadId]) expect([id, drops(changes, id)]).toEqual([id, true])
    expect(await seeGathering(call, threadId)).toEqual(NOT_FOUND)
    expect(await seeGathering(meera.call, threadId)).toMatchObject({ ok: true })
  })

  it('a story that a core member takes out leaves its side, and goes with its links', async () => {
    const { meera, appa, circle } = family
    const { threadId, storyId } = await told()
    const side = await sideAloud(paati, threadId)
    const [gone, stays] = [await linkTo(appa.call, storyId), await linkTo(appa.call, side.id)]
    const screen = await watches(appa.call)
    must(await meera.call('takeOutStory' as never, { circleId: circle.id, turnId: storyId } as never))
    await family.world.settle()
    const changes = await screen()
    expect(drops(changes, storyId)).toBe(true)
    expect(drops(changes, side.id)).toBe(false)
    expect(await Promise.all([gone, stays].map(works))).toEqual([false, true])
    expect(JSON.stringify(await everything(appa.call, threadId))).not.toContain(storyId)
  })

  it.each(['his other phone', 'the circle, through a side that left'])(
    'a question whose asker has closed their account goes from open screens with its answer: %s',
    async (where) => {
      const { arjun, appa, meera } = family
      const { threadId, storyId } = await told()
      const { call } = where === 'his other phone' ? arjun : appa
      if (call === appa.call) {
        const side = await sideAloud(paati, threadId)
        must(await leaveGathering(paati.call, side.threadId))
      }
      must(await closeAccount(meera.call, { password: PASSWORD }))
      await family.world.settle()
      expect(await wordsIn(call, threadId)).toHaveLength(2)
      const screen = await watches(call)
      await deletes(arjun, storyId)
      const changes = await screen()
      expect(drops(changes, storyId)).toBe(true)
      const isThere = (await seeGathering(call, threadId)).ok
      expect({ isThere, isDropped: drops(changes, threadId) }).toEqual({ isThere, isDropped: !isThere })
    },
  )
})
