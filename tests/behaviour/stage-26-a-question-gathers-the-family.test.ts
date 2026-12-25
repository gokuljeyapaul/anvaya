import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import {
  addSaid,
  addSide,
  ASKED,
  ASKED_DAILY_MAX,
  asks,
  cardsOf,
  gatheredFamily,
  giveSideJudge,
  handOver,
  leaveGathering,
  says,
  seeGathering,
  seeSideHint,
  SIDES_MAX,
  TOLD,
  waitedFor,
  wordsIn,
} from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { allowsAi } from '../support/helper'
import { seeNews } from '../support/home'
import { must } from '../support/people'
import { BAD, NOT_FOUND } from '../support/safety'
import { recordsFor } from '../support/sounds'
import { everyPage, seeCircleTimeline, seesIn, wordsOf, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

describe('26. A question gathers the family', () => {
  let family: GatheredFamily
  beforeEach(async () => {
    family = await gatheredFamily()
  })
  afterEach(() => {
    expect(family.world.problems).toEqual([])
  })
  const further = async (text: string) => {
    const { arjun, appa, circle, threadId } = family
    const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
    return asks(arjun.call, circle, appa, text, { gatheringId })
  }

  it('26.1 Whoever can hear a story can add their own side to it, spoken or written, and the circle hears it once it is found fine.', async () => {
    const { world, arjun, meera, appa, paati, threadId } = family
    const written = must(await addSide(meera.call, threadId, 'She told me it was sunny.'))
    const audioId = await recordsFor(world, paati.call, { minutes: 1 })
    const spoken = must(await addSaid(paati.call, threadId, { kind: 'audio', audioId } as never))
    for (const { call } of [arjun, meera, appa, paati]) {
      const { threads } = must(await seeGathering(call, threadId))
      expect(threads.slice(1)).toMatchObject([
        { sideOf: threadId, teller: { name: 'Meera' }, turns: [{ id: written.id }] },
        { sideOf: threadId, teller: { name: 'Kamala' }, turns: [{ id: spoken.id, hasAudio: true }] },
      ])
      must(await call('play', { turnId: spoken.id }))
    }
    must(await addSide(paati.call, threadId, `Words ${BAD}`))
    expect(must(await seeGathering(meera.call, threadId)).threads).toHaveLength(3)
    const suresh = await newPerson(world, 'Suresh')
    expect(await addSide(suresh.call, threadId, 'Hello')).toEqual(NOT_FOUND)
  })

  it('26.2 What the one who asked and the one who told say to each other stays between them, whoever adds a side.', async () => {
    const { arjun, meera, appa, paati, threadId } = family
    must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    await says(arjun.call, threadId, 'Only for you, Appa.')
    expect(await wordsIn(appa.call, threadId)).toContain('Only for you, Appa.')
    for (const { call } of [meera, paati]) {
      expect(await wordsIn(call, threadId)).toEqual([ASKED, TOLD, 'I had no umbrella.'])
      expect(await call('reply', { threadId, said: { kind: 'text', text: 'Me too' } })).toEqual(NOT_FOUND)
    }
  })

  it('26.3 A question waits for whoever was asked until they answer it, whatever others add.', async () => {
    const { arjun, meera, appa, paati, circle, threadId } = family
    const { thread } = must(await further('Were you a good boy?'))
    must(await addSide(paati.call, threadId, 'He was not!'))
    must(await addSide(meera.call, threadId, 'My car is red.'))
    must(await addSide(appa.call, threadId, 'It is a nice car.'))
    for (const { call } of [arjun, appa]) expect(await waitedFor(call, circle, threadId)).toEqual(['Raman'])
    await says(appa.call, thread.id, 'I was, mostly.')
    for (const { call } of [arjun, appa]) expect(await waitedFor(call, circle, threadId)).toEqual([])
  })

  it('26.4 Whoever asked can ask further in the same gathering, the same person or another, and each question waits by itself.', async () => {
    const { arjun, appa, paati, circle, threadId } = family
    const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
    must(await further('And then?'))
    const { thread } = must(await asks(arjun.call, circle, paati, 'Was he late?', { gatheringId }))
    expect(await waitedFor(arjun.call, circle, threadId)).toEqual(['Raman', 'Kamala'])
    expect(await waitedFor(appa.call, circle, threadId)).toEqual(['Raman'])
    await says(paati.call, thread.id, 'Always.')
    expect(await waitedFor(arjun.call, circle, threadId)).toEqual(['Raman'])
  })

  it('26.5 If somebody can’t answer, whoever asked can ask somebody else instead. The first isn’t waited for any more, and may still tell.', async () => {
    const { arjun, appa, paati, circle } = family
    const first = must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id
    must(await handOver(arjun.call, first, paati))
    expect(await waitedFor(arjun.call, circle, first)).toEqual(['Kamala'])
    expect(await waitedFor(appa.call, circle, first)).toEqual([])
    await says(appa.call, first, 'My uncle did.')
    expect(await wordsIn(arjun.call, first)).toContain('My uncle did.')
  })

  it('26.6 A new story can start from another, and each shows the other only to whoever may hear it.', async () => {
    const { arjun, meera, paati, circle, threadId } = family
    const { thread } = must(await asks(meera.call, circle, paati, 'Do you like rain?', { startedFrom: threadId }))
    expect(must(await seeGathering(paati.call, thread.id)).startedFrom).toMatchObject({ id: threadId })
    expect(must(await seeGathering(meera.call, threadId)).ledTo).toMatchObject([{ id: thread.id }])
    expect(must(await seeGathering(arjun.call, threadId)).ledTo).toEqual([])
  })

  it('26.7 A side can become a story of its own. The recording and who may hear it stay as they are.', async () => {
    const { world, arjun, meera, paati, threadId } = family
    const audioId = await recordsFor(world, paati.call, { minutes: 1 })
    const side = must(await addSaid(paati.call, threadId, { kind: 'audio', audioId } as never))
    expect(await leaveGathering(meera.call, side.threadId)).toEqual(NOT_FOUND)
    must(await leaveGathering(arjun.call, side.threadId))
    expect(must(await seeGathering(meera.call, threadId)).threads).toHaveLength(1)
    const own = must(await seeGathering(meera.call, side.threadId))
    expect(own).toMatchObject({ threads: [{ turns: [{ id: side.id }] }], startedFrom: { id: threadId } })
    must(await meera.call('play', { turnId: side.id }))
    const suresh = await newPerson(world, 'Suresh')
    expect(await seeGathering(suresh.call, side.threadId)).toEqual(NOT_FOUND)
  })

  it('26.8 A question with everything that belongs to it is one entry on a timeline, and comes up when somebody can hear something new in it.', async () => {
    const { arjun, meera, paati, circle, threadId } = family
    await writes(arjun.call, 'Rain at last', [circle])
    expect(await seesIn(meera.call, circle)).toEqual(['Rain at last', 'question'])
    const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    expect(await seesIn(meera.call, circle)).toEqual(['question', 'Rain at last'])
    const [card] = await cardsOf(meera.call, circle)
    expect(card).toMatchObject({ gathering: { sides: 1, latest: { turnId: side.id, from: { name: 'Kamala' } } } })
    const [newest] = must(await seeNews(meera.call)).items
    expect(newest).toMatchObject({ turnId: side.id, sideOf: threadId, arrivedAt: card?.arrivedAt })
  })

  it('26.9 Pages miss and repeat nothing while entries come up.', async () => {
    const { arjun, meera, paati, circle, threadId } = family
    for (let i = 1; i <= 3; i += 1) await writes(arjun.call, `Day ${String(i)}`, [circle])
    let count = 0
    const pages = await everyPage(
      (paging) => seeCircleTimeline(meera.call, circle, paging),
      { limit: 1 },
      () => addSide(paati.call, threadId, `Side ${String((count += 1))}`),
    )
    expect(pages.flatMap(wordsOf)).toEqual(['Day 3', 'Day 2', 'Day 1', 'question'])
  })

  it('26.10 Whoever deletes their story deletes only that. The question and the sides stay.', async () => {
    const { meera, appa, paati, threadId, storyId } = family
    must(await addSide(paati.call, threadId, 'I had no umbrella.'))
    must(await appa.call('deleteTurn', { turnId: storyId }))
    expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, 'I had no umbrella.'])
  })

  it('26.11 Before a written side goes, its writer can hear that it sounds like a story of its own. Only with a yes to AI, and it decides nothing.', async () => {
    const { world, arjun, meera, appa, circle } = family
    const judged = giveSideJudge(world.ai)
    const asksAndTells = async () => {
      const { id } = must(await asks(arjun.call, circle, appa, 'Did you have a car?')).thread
      must(await arjun.call('confirmSpeaker', { turnId: (await says(appa.call, id, 'Only a bicycle.')).id }))
      return id
    }
    const text = 'My new car is red.'
    expect(must(await seeSideHint(meera.call, await asksAndTells(), text))).toEqual({ soundsLikeItsOwn: false })
    expect(judged).toEqual([])
    for (const { call } of [arjun, appa, meera]) await allowsAi(call)
    const threadId = await asksAndTells()
    expect(must(await seeSideHint(meera.call, threadId, text))).toEqual({ soundsLikeItsOwn: true })
    must(await addSide(meera.call, threadId, text))
    expect(must(await seeGathering(arjun.call, threadId)).threads).toHaveLength(2)
  })

  it('26.12 One person adds at most 5 sides to a gathering, and nobody is asked there more than 5 times a day.', async () => {
    const { meera, paati, threadId } = family
    for (let i = 0; i < SIDES_MAX; i += 1) must(await addSide(paati.call, threadId, `Side ${String(i)}`))
    expect(await addSide(paati.call, threadId, 'One more')).toEqual({ ok: false, error: 'sides_full' })
    must(await addSide(meera.call, threadId, 'Mine'))
    for (let i = 0; i < ASKED_DAILY_MAX; i += 1) must(await further(`And ${String(i)}?`))
    expect(await further('And?')).toEqual({ ok: false, error: 'too_many_tries' })
  })
})
