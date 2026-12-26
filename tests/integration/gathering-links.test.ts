import { expect, it, vi } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import { seeShelf, shelves, withAChild } from '../support/children'
import {
  addSaid,
  addSide,
  ASKED,
  asks,
  cardsOf,
  gatheredFamily,
  leaveGathering,
  says,
  seeGathering,
  TOLD,
  wordsIn,
} from '../support/gatherings'
import { allowsAi } from '../support/helper'
import { seeNews } from '../support/home'
import { must } from '../support/people'
import { NOT_FOUND, report } from '../support/safety'
import { recordsFor } from '../support/sounds'
import { joins } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
type Said = Parameters<typeof addSaid>[2]

it('a new story remembers where it began, and each shows the other only to whoever may hear it', async () => {
  const { arjun, meera, appa, paati, circle, threadId } = await gatheredFamily()
  const begun = must(await asks(meera.call, circle, paati, 'Did you like rain?', { startedFrom: threadId })).thread.id
  for (const { call } of [meera, paati]) {
    expect(must(await seeGathering(call, begun))).toMatchObject({
      threads: [{ id: begun }],
      startedFrom: { id: threadId, question: ASKED, teller: { name: 'Raman' } },
      ledTo: [],
    })
    expect(must(await seeGathering(call, threadId)).ledTo).toMatchObject([{ id: begun, waiting: true }])
  }
  for (const { call } of [arjun, appa]) {
    expect(must(await seeGathering(call, threadId)).ledTo).toEqual([])
    expect(JSON.stringify(must(await seeGathering(call, threadId)))).not.toContain(begun)
  }
  const { id: turnId } = await says(paati.call, begun, 'Only from inside.')
  must(await meera.call('confirmSpeaker', { turnId }))
  expect(must(await seeGathering(arjun.call, threadId)).ledTo).toMatchObject([{ id: begun, waiting: false }])
})

it('where a story began is no way to learn that there is something else', async () => {
  const { world, arjun, meera, appa, paati, circle } = await gatheredFamily()
  const secret = must(await asks(arjun.call, circle, appa, 'Were you afraid?')).thread.id
  await says(appa.call, secret, 'Every day.')
  // Arjun may, and whoever he asks learns nothing of it.
  const begun = must(await asks(arjun.call, circle, meera, 'Was he ever afraid?', { startedFrom: secret })).thread.id
  const [seen, own] = [must(await seeGathering(meera.call, begun)), must(await seeGathering(arjun.call, begun))]
  expect(own.startedFrom).toMatchObject({ id: secret })
  expect(seen.startedFrom).toBeNull()
  expect(JSON.stringify(seen)).not.toContain(secret)

  const nowhere = { startedFrom: crypto.randomUUID() }
  expect(await asks(meera.call, circle, paati, 'And you?', { startedFrom: secret })).toEqual(NOT_FOUND)
  expect(await asks(meera.call, circle, paati, 'And you?', nowhere)).toEqual(NOT_FOUND)
  const cousins = must(await startAlone(arjun.call, 'Cousins'))
  const kavya = await newPerson(world, 'Kavya')
  await joins(world, cousins, kavya)
  expect(await asks(arjun.call, cousins, kavya, 'And you?', { startedFrom: secret })).toEqual(NOT_FOUND)
})

it('a side becomes a story of its own, with its recording, its words and everybody who heard it', async () => {
  const { world, arjun, meera, appa, paati, circle, threadId } = await gatheredFamily()
  const audioId = await recordsFor(world, paati.call, { minutes: 1 })
  const side = must(await addSaid(paati.call, threadId, { kind: 'audio', audioId } as Said))
  await says(arjun.call, side.threadId, 'Only for you, Paati.')
  must(await addSide(meera.call, side.threadId, 'I remember that sari.'))
  must(await addSide(meera.call, threadId, 'This stays.'))
  const stored = [...world.files.stored].toSorted()
  must(await meera.call('markHeard', { threadId: side.threadId, turnId: side.id }))

  for (const { call } of [meera, appa]) expect(await leaveGathering(call, side.threadId)).toEqual(NOT_FOUND)
  must(await leaveGathering(paati.call, side.threadId))
  // A phone that lost the answer sends it again.
  must(await leaveGathering(arjun.call, side.threadId))

  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, TOLD, 'This stays.'])
  expect(must(await seeGathering(meera.call, threadId)).ledTo).toMatchObject([{ id: side.threadId }])
  const own = must(await seeGathering(meera.call, side.threadId))
  expect(own.id).not.toBe(must(await seeGathering(meera.call, threadId)).id)
  expect(own.startedFrom).toMatchObject({ id: threadId })
  // What was added to it went along, and what the two said stays between them.
  expect(own.threads).toMatchObject([{ id: side.threadId, turns: [{ id: side.id }] }, { sideOf: side.threadId }])
  expect(own.threads[0]?.turns).toHaveLength(1)
  expect(await wordsIn(paati.call, side.threadId)).toContain('Only for you, Paati.')
  expect([...world.files.stored].toSorted()).toEqual(stored)
  must(await meera.call('play', { turnId: side.id }))
  // Nobody hears of it as if it were new.
  expect(must(await seeNews(meera.call)).items.map(({ turnId }) => turnId)).not.toContain(side.id)
  must(await addSide(appa.call, side.threadId, 'It was green.'))
  // It isn't a question, so it isn't among them.
  const { items } = must(await meera.call('seeThreads', { circleId: circle.id }))
  expect(items.map(({ id }) => id)).toEqual([threadId])
})

it('only a side can leave, and one that is held shows nothing of itself to whoever asked', async () => {
  const { world, arjun, appa, paati, circle, threadId } = await gatheredFamily()
  for (const { call } of [arjun, appa]) expect(await leaveGathering(call, threadId)).toEqual(NOT_FOUND)
  const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
  const { thread } = must(await asks(arjun.call, circle, paati, 'And you?', { gatheringId }))
  expect(await leaveGathering(arjun.call, thread.id)).toEqual(NOT_FOUND)
  world.safety.broken.add('look')
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  expect(await leaveGathering(arjun.call, side.threadId)).toEqual(NOT_FOUND)
  must(await leaveGathering(paati.call, side.threadId))
  expect(must(await seeGathering(arjun.call, threadId)).ledTo).toEqual([])
})

it('leaving a gathering opens nothing for somebody who reported it, and moves nothing on the timeline', async () => {
  const { meera, appa, paati, arjun, circle, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await report(meera.call, { kind: 'turn', id: side.id }))
  const [before] = await cardsOf(appa.call, circle)
  must(await leaveGathering(arjun.call, side.threadId))
  expect(await seeGathering(meera.call, side.threadId)).toEqual(NOT_FOUND)
  expect(must(await seeGathering(meera.call, threadId)).ledTo).toEqual([])
  expect(await cardsOf(meera.call, circle)).toHaveLength(1)
  const cards = await cardsOf(appa.call, circle)
  // The question goes back to where it was before the side came.
  expect(cards).toMatchObject([
    { kind: 'story', from: { name: 'Kamala' }, arrivedAt: before?.arrivedAt, turn: { turnId: side.id } },
    { kind: 'question', turn: { threadId }, gathering: { sides: 0 } },
  ])
})

it('a side on a child’s shelf stays there when it becomes a story of its own', async () => {
  const world = await createWorld()
  const { arjun, meera, circle, child } = await withAChild(world)
  const [thread] = must(await arjun.call('seeThreads', { circleId: circle.id })).items
  await allowsAi(arjun.call)
  const audioId = await recordsFor(world, arjun.call, { minutes: 1 })
  const side = must(await addSaid(arjun.call, thread?.id ?? '', { kind: 'audio', audioId } as Said))
  await world.settle()
  // Nothing comes to a child by itself.
  expect(must(await seeShelf(meera.call, child.id)).items).toEqual([])
  await shelves(meera.call, child.id, side.id)
  must(await leaveGathering(arjun.call, side.threadId))
  expect(must(await seeShelf(meera.call, child.id)).items).toMatchObject([{ turnId: side.id, isOpen: true }])
})
