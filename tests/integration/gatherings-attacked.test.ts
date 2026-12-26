import { expect, it, vi } from 'vitest'
import type { PersonId } from '@anvaya/shared'
import { closeAccount } from '../support/closing'
import { leaveCircle, PASSWORD, removeMember } from '../support/circles'
import {
  addSide,
  ASKED,
  asks,
  cardsOf,
  gatheredFamily,
  handOver,
  leaveGathering,
  refusalOf,
  says,
  seeGathering,
  SIDES_MAX,
  waitedFor,
  wordsIn,
} from '../support/gatherings'
import { arjunAsksAppa, must } from '../support/people'
import { BAD, holdBack, NOT_FOUND, report } from '../support/safety'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

it('nobody but the two and whoever asked learns that a question went to somebody else', async () => {
  const { arjun, meera, appa, paati, circle, threadId, storyId } = await gatheredFamily()
  must(await addSide(meera.call, threadId, 'I have the photo!'))
  must(await appa.call('deleteTurn', { turnId: storyId }))
  const seen = async () => [
    must(await seeGathering(paati.call, threadId)),
    await cardsOf(paati.call, circle),
    must(await paati.call('seeThreads', { circleId: circle.id })).items,
  ]
  const before = await seen()
  must(await handOver(arjun.call, threadId, meera))
  expect(await seen()).toEqual(before)
})

it('a question that nobody else can read yet still waits for the first', async () => {
  const family = await gatheredFamily()
  const { world, arjun, meera, appa, circle } = family
  const first = must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id
  world.safety.broken.add('look')
  // The copy has the same words, so it would be open at once with what was found of them before.
  await world.db.query('delete from safety_look')
  const { thread } = must(await handOver(arjun.call, first, meera))
  expect(await meera.call('seeThread', { threadId: thread.id })).toEqual(NOT_FOUND)
  expect(await waitedFor(appa.call, circle, first)).toEqual(['Raman'])
})

it.each(['leaves', 'closes the account'])('a question is not lost when the second one %s', async (how) => {
  const { world, arjun, meera, appa, circle } = await gatheredFamily()
  const first = must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id
  must(await handOver(arjun.call, first, meera))
  must(
    how === 'leaves' ? await leaveCircle(meera.call, circle) : await closeAccount(meera.call, { password: PASSWORD }),
  )
  await world.settle()
  // Whoever has gone can’t answer it, so it waits for the one who still can.
  expect(await waitedFor(arjun.call, circle, first)).toEqual(['Raman'])
  expect(await waitedFor(appa.call, circle, first)).toEqual(['Raman'])
})

it('a question can’t be handed again to somebody who was taken out of the circle', async () => {
  const world = await createWorld()
  const { arjun, circle, thread } = await arjunAsksAppa(world)
  const { rows } = await world.db.query<{ id: PersonId }>(
    `with elder as (insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from elder returning person_id as id`,
    [circle.id],
  )
  const amma = { id: rows[0]?.id ?? ('' as PersonId) }
  must(await handOver(arjun, thread.id, amma, true))
  must(await removeMember(arjun, circle, amma.id))
  expect(refusalOf(await handOver(arjun, thread.id, amma, true))).toBe('invalid_request')
})

it('a side that becomes a story of its own takes nothing away from anybody', async () => {
  const { meera, appa, paati, threadId, storyId } = await gatheredFamily()
  const side = must(await addSide(meera.call, threadId, 'I have the photo!'))
  must(await appa.call('deleteTurn', { turnId: storyId }))
  expect(await wordsIn(paati.call, threadId)).toEqual([ASKED, 'I have the photo!'])
  must(await leaveGathering(meera.call, side.threadId))
  expect(await wordsIn(paati.call, threadId).catch(() => null)).toEqual([ASKED])
})

it('the question stays for a side of a side, when the one between is taken out or held', async () => {
  const { arjun, meera, appa, paati, circle, threadId, storyId } = await gatheredFamily()
  const side = must(await addSide(meera.call, threadId, 'I have the photo!'))
  must(await addSide(paati.call, side.threadId, 'Show me!'))
  must(await appa.call('deleteTurn', { turnId: storyId }))
  must(await arjun.call('takeOutStory', { circleId: circle.id, turnId: side.id }))
  expect(await wordsIn(paati.call, threadId).catch(() => null)).toEqual([ASKED, 'Show me!'])
})

it('what somebody says between the two in a side is no side', async () => {
  const { arjun, paati, meera, circle, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  const { id: turnId } = await says(paati.call, side.threadId, 'Don’t tell Appa: I hid it.')
  expect(refusalOf(await arjun.call('confirmSpeaker', { turnId }))).toBe('invalid_request')
  for (let i = 1; i < SIDES_MAX; i += 1) must(await addSide(paati.call, threadId, `Side ${String(i)}`))
  const [card] = await cardsOf(meera.call, circle)
  expect(card?.gathering?.sides).toBe(SIDES_MAX)
  expect(JSON.stringify(card)).not.toContain(turnId)
})

it('nobody learns when a held side was told, not even from the end of a page', async () => {
  const family = await gatheredFamily()
  const { meera, paati, circle, threadId } = family
  const before = JSON.stringify(await cardsOf(meera.call, circle))
  const letGo = holdBack(family)
  must(await addSide(paati.call, threadId, `Words ${BAD}`))
  letGo()
  await family.world.settle()
  expect(JSON.stringify(await cardsOf(meera.call, circle))).toBe(before)
})

it('a side of a side doesn’t say that there is one between that somebody reported', async () => {
  const { meera, appa, paati, circle, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  const nested = must(await addSide(appa.call, side.threadId, 'She never has.'))
  must(await report(meera.call, { kind: 'turn', id: side.id }))
  const seen = JSON.stringify([
    must(await seeGathering(meera.call, threadId)),
    await cardsOf(meera.call, circle),
    must(await meera.call('seeThread', { threadId: nested.threadId })),
  ])
  for (const hint of [side.id, side.threadId, 'Kamala']) expect(seen).not.toContain(hint)
})

it('closing an account doesn’t say who else was asked', async () => {
  const { world, arjun, meera, appa, circle } = await gatheredFamily()
  const first = must(await asks(arjun.call, circle, appa, 'Who taught you to swim?')).thread.id
  const { thread } = must(await handOver(arjun.call, first, meera))
  await says(appa.call, first, 'My uncle.')
  const told = must(await seeGathering(arjun.call, first)).threads[0]?.turns[1]
  must(await arjun.call('confirmSpeaker', { turnId: told?.id ?? '' }))
  const seen = JSON.stringify(must(await seeGathering(meera.call, first)))
  expect(seen).toContain('My uncle.')
  // Appa hears nothing of whom Arjun asked instead, before she told anything.
  const his = JSON.stringify([must(await seeGathering(appa.call, first)), await cardsOf(appa.call, circle)])
  for (const hint of [thread.id, 'Meera']) expect(his).not.toContain(hint)
  await world.settle()
})

it('a side that was held stands nowhere as told before the circle could hear it', async () => {
  const { world, meera, paati, circle, threadId } = await gatheredFamily()
  world.safety.broken.add('look')
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  world.safety.broken.clear()
  const other = must(await addSide(meera.call, threadId, 'I have the photo!'))
  await world.db.query(`update safety_check set next_try_at = now() where status = 'waiting'`)
  await world.tick()
  // In the order they came, or its place shows that it had been there all along.
  const threads = must(await seeGathering(meera.call, threadId)).threads.map(({ id }) => id)
  expect.soft(threads).toEqual([threadId, other.threadId, side.threadId])
  must(await leaveGathering(paati.call, side.threadId))
  const [begun] = must(await seeGathering(meera.call, threadId)).ledTo
  const [card] = await cardsOf(meera.call, circle)
  const cameAt = must(await seeGathering(meera.call, side.threadId)).threads[0]?.turns[0]?.createdAt ?? ''
  expect.soft((begun?.askedAt ?? '') >= cameAt).toBe(true)
  expect.soft((card?.gathering?.askedAt ?? '') >= cameAt).toBe(true)
})
