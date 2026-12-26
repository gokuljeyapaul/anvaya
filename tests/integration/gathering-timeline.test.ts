import { expect, it, vi } from 'vitest'
import { addSide, ASKED, asks, cardsOf, gatheredFamily, handOver, says, seeGathering } from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { must } from '../support/people'
import { BAD, block, report } from '../support/safety'
import { everyPage, seeCircleTimeline, sees, seesIn, seeTimeline, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000 })
const many = async ({ arjun, circle }: GatheredFamily, count: number) => {
  for (let i = 1; i <= count; i += 1) await writes(arjun.call, `Day ${String(i)}`, [circle])
}

it('an entry says what is in there, as far as the person looking may hear it', async () => {
  const { arjun, meera, paati, circle, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  const { id: gatheringId, threads } = must(await seeGathering(arjun.call, threadId))
  const further = must(await asks(arjun.call, circle, paati, 'And you?', { gatheringId })).thread
  const about = { circleId: circle.id, gatheringId, question: ASKED, waiting: false, sides: 1 }
  const people = { askedBy: { name: 'Arjun' }, teller: { name: 'Raman' } }
  const entry = {
    id: gatheringId,
    kind: 'question',
    from: { name: 'Arjun' },
    circles: [{ id: circle.id, name: circle.name }],
    private: false,
    happened: null,
    turn: { threadId, turnId: threads[0]?.turns[0]?.id },
  }
  const latest = { threadId: side.threadId, turnId: side.id, kind: 'story', from: { name: 'Kamala' } }
  expect(await cardsOf(meera.call, circle)).toMatchObject([
    { ...entry, gathering: { ...about, ...people, waitingFor: [], latest } },
  ])
  const waitingFor = [{ threadId: further.id, teller: { name: 'Kamala' } }]
  for (const { call } of [arjun, paati]) {
    expect(await cardsOf(call, circle)).toMatchObject([
      { ...entry, gathering: { ...about, ...people, waitingFor, latest: { kind: 'question', threadId: further.id } } },
    ])
  }
  expect(must(await seeTimeline(meera.call)).items).toEqual(must(await seeCircleTimeline(meera.call, circle)).items)
  // Nobody knows when it happened, whatever was added.
  expect(await sees(meera.call, { order: 'happened' })).toEqual([])
})

it('what the two say to each other moves the entry for them, and for nobody else', async () => {
  const family = await gatheredFamily()
  const { arjun, meera, appa, circle, threadId } = family
  await many(family, 1)
  await says(arjun.call, threadId, 'Only for you, Appa.')
  for (const { call } of [arjun, appa]) expect(await seesIn(call, circle)).toEqual(['question', 'Day 1'])
  expect(await seesIn(meera.call, circle)).toEqual(['Day 1', 'question'])
  expect((await cardsOf(meera.call, circle))[0]?.gathering?.latest).toMatchObject({ kind: 'story' })
})

it('a side comes up when it can first be heard, not when it was told', async () => {
  const family = await gatheredFamily()
  const { world, meera, paati, circle, threadId } = family
  world.safety.broken.add('look')
  must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  world.safety.broken.clear()
  await many(family, 1)
  expect(await seesIn(meera.call, circle)).toEqual(['Day 1', 'question'])
  await world.db.query(`update safety_check set next_try_at = now() where status = 'waiting'`)
  await world.tick()
  expect(await seesIn(meera.call, circle)).toEqual(['question', 'Day 1'])
})

it('a side that is held, reported or from somebody blocked moves and counts nothing', async () => {
  const family = await gatheredFamily()
  const { arjun, meera, appa, paati, circle, threadId } = family
  await many(family, 1)
  must(await addSide(paati.call, threadId, `Words ${BAD}`))
  for (const { call } of [arjun, meera, appa]) {
    expect(await seesIn(call, circle)).toEqual(['Day 1', 'question'])
    expect((await cardsOf(call, circle))[0]).toMatchObject({ gathering: { sides: 0 } })
  }
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await report(meera.call, { kind: 'turn', id: side.id }))
  must(await block(appa.call, paati))
  for (const { call } of [meera, appa]) {
    expect(await seesIn(call, circle)).toEqual(['Day 1', 'question'])
    expect((await cardsOf(call, circle))[0]).toMatchObject({ gathering: { sides: 0, latest: { kind: 'story' } } })
  }
  expect(await seesIn(arjun.call, circle)).toEqual(['question', 'Day 1'])
})

it('an entry begins with the first thing that somebody may hear', async () => {
  const { meera, paati, circle, threadId, storyId } = await gatheredFamily()
  const [question] = must(await seeGathering(meera.call, threadId)).threads[0]?.turns ?? []
  must(await report(meera.call, { kind: 'turn', id: question?.id ?? '' }))
  const start = { kind: 'story', from: { name: 'Raman' }, turn: { turnId: storyId }, gathering: { question: null } }
  expect(await cardsOf(meera.call, circle)).toMatchObject([start])
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await report(meera.call, { kind: 'turn', id: storyId }))
  expect(await cardsOf(meera.call, circle)).toMatchObject([
    { kind: 'story', from: { name: 'Kamala' }, turn: { turnId: side.id }, gathering: { teller: { name: 'Kamala' } } },
  ])
})

it('a question that was handed over is still one entry', async () => {
  const { arjun, meera, appa, circle } = await gatheredFamily()
  const first = must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id
  const { thread } = must(await handOver(arjun.call, first, meera))
  const [card, ...others] = await cardsOf(arjun.call, circle)
  expect(card).toMatchObject({
    turn: { threadId: first },
    gathering: { waiting: false, waitingFor: [{ threadId: thread.id, teller: { name: 'Meera' } }] },
  })
  expect(others).toHaveLength(1)
  expect(await cardsOf(meera.call, circle)).toMatchObject([{ turn: { threadId: thread.id } }, {}])
})

it.each([1, 2, 3])('pages of %d miss and repeat nothing while entries come up between them', async (limit) => {
  const family = await gatheredFamily()
  const { arjun, meera, appa, paati, circle, threadId } = family
  await many(family, 3)
  const { id: turnId, threadId: newer } = await says(
    appa.call,
    must(await asks(arjun.call, circle, appa, 'And your school?')).thread.id,
    'Under a tree.',
  )
  must(await arjun.call('confirmSpeaker', { turnId }))
  const see = (paging: object) => seeCircleTimeline(meera.call, circle, paging)
  const ids = (pages: { items: { id: string }[] }[]) => pages.flatMap(({ items }) => items.map(({ id }) => id))
  const all = ids([must(await see({}))])
  expect(all).toHaveLength(5)
  let count = 0
  const pages = await everyPage(see, { limit }, async () => {
    count += 1
    // One that was read already, and one that is still to come.
    must(await addSide(paati.call, newer, `School ${String(count)}`))
    must(await addSide(paati.call, threadId, `Bus ${String(count)}`))
  })
  expect(ids(pages)).toEqual(all)
  // From the top again, both have come up.
  expect((await seesIn(meera.call, circle)).slice(0, 2)).toEqual(['question', 'question'])
})
