import { expect, it, vi } from 'vitest'
import { createChild, removeChild } from '../support/children'
import { setRole } from '../support/circles'
import { renames } from '../support/conversations'
import { addSide, asks, cardsOf, gatheredFamily, handOver, says, seeGathering } from '../support/gatherings'
import { keepChildOut } from '../support/parents'
import { must } from '../support/people'
import { everyPage, seeCircleTimeline } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000 })

it('the entry of a question says which child it was asked for, and what the two call it', async () => {
  const { world, arjun, meera, appa, circle } = await gatheredFamily()
  const child = must(await createChild(arjun.call, circle))
  const { thread } = must(await asks(arjun.call, circle, appa, 'Did you have a dog?', { forChildId: child.id }))
  must(await renames(arjun.call, thread, 'The dog'))
  const { id: turnId } = await says(appa.call, thread.id, 'A brown one.')
  must(await arjun.call('confirmSpeaker', { turnId }))
  await world.settle()
  const forHim = { name: child.name, childId: child.id }
  for (const [call, forChild] of [
    [arjun.call, forHim],
    [meera.call, { name: child.name }],
  ] as const) {
    const [entry] = await cardsOf(call, circle)
    expect(entry).toMatchObject({ turn: { threadId: thread.id }, gathering: { title: 'The dog' } })
    expect([entry?.turn?.forChild, entry?.gathering?.forChild]).toEqual([forChild, forChild])
  }
  must(await removeChild(arjun.call, child.id))
  const [entry] = await cardsOf(meera.call, circle)
  expect(entry?.turn).not.toHaveProperty('forChild')
  expect(entry?.gathering).not.toHaveProperty('forChild')
})

it('a further question can be for a child too, and what it led to shows its title and the child', async () => {
  const { arjun, meera, appa, circle, threadId } = await gatheredFamily()
  const child = must(await createChild(arjun.call, circle))
  const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
  const forChildId = child.id
  const further = must(await asks(arjun.call, circle, appa, 'Was it far?', { gatheringId, forChildId })).thread
  expect(further.turns).toMatchObject([{ forChild: { childId: child.id } }])
  const next = must(await asks(arjun.call, circle, meera, 'And you?', { startedFrom: threadId, forChildId })).thread
  must(await renames(arjun.call, next, 'Bus stops'))
  const { ledTo } = must(await seeGathering(arjun.call, threadId))
  expect(ledTo).toMatchObject([{ id: next.id, title: 'Bus stops', forChild: { name: child.name } }])
})

it('nobody asks further for the child of somebody else', async () => {
  const { arjun, meera, appa, circle, threadId } = await gatheredFamily()
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const child = must(await createChild(meera.call, circle))
  const { id: gatheringId } = must(await seeGathering(arjun.call, threadId))
  const more = { gatheringId, forChildId: child.id }
  expect(await asks(arjun.call, circle, appa, 'Was it far?', more)).toEqual({ ok: false, error: 'not_found' })
})

it('handed over twice, the question is still for the child', async () => {
  const { arjun, meera, appa, paati, circle, world } = await gatheredFamily()
  const child = must(await createChild(arjun.call, circle))
  const first = must(await asks(arjun.call, circle, appa, 'Who sang?', { forChildId: child.id })).thread.id
  must(await handOver(arjun.call, first, meera))
  await world.db.query('update circle_member set removed_at = now() where person_id = $1', [meera.id])
  const { turns } = must(await handOver(arjun.call, first, paati)).thread
  expect(turns).toMatchObject([{ text: 'Who sang?', forChild: { name: child.name, childId: child.id } }])
})

it('a question for a child who was kept out meanwhile isn’t handed over, neither for the child nor without', async () => {
  const { arjun, meera, appa, paati, circle } = await gatheredFamily()
  const child = must(await createChild(arjun.call, circle))
  const ask = async () => must(await asks(arjun.call, circle, appa, 'Who sang?', { forChildId: child.id })).thread.id
  const [never, once] = [await ask(), await ask()]
  must(await handOver(arjun.call, once, meera))
  must(await keepChildOut(arjun.call, child.id, circle))
  const no = { ok: false, error: 'child_not_allowed_here' }
  for (const threadId of [never, once]) expect(await handOver(arjun.call, threadId, paati)).toEqual(no)
  expect(JSON.stringify(must(await arjun.call('seeThreads', { circleId: circle.id })))).not.toContain(paati.id)
  // Without the profile there is no child to keep out, and it is only a question of their own.
  must(await removeChild(arjun.call, child.id))
  const { turns } = must(await handOver(arjun.call, never, paati)).thread
  expect(turns).toHaveLength(1)
  expect(turns[0]).not.toHaveProperty('forChild')
})

it('a gathering is found on the days up to which something was added, as it was then', async () => {
  const { world, meera, paati, circle, threadId, storyId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  const told = (id: string, at: string) =>
    world.db.query('update turn set created_at = $2, speaker_confirmed_at = $2 where id = $1', [id, at])
  await told(storyId, '2025-06-03T10:00:00Z')
  await told(side.id, '2025-06-20T10:00:00Z')
  const on = async (from?: string, to?: string) => {
    const paging = { ...(from !== undefined && { from }), ...(to !== undefined && { to }) }
    const pages = await everyPage((more) => seeCircleTimeline(meera.call, circle, { ...more, limit: 1 }), paging)
    return pages.flatMap(({ items }) => items.map(({ gathering }) => gathering?.latest.turnId))
  }
  expect(await on('2025-06-03', '2025-06-03')).toEqual([storyId])
  expect(await on(undefined, '2025-06-19')).toEqual([storyId])
  expect(await on('2025-06-04', '2025-06-19')).toEqual([])
  expect(await on('2025-06-20')).toEqual([side.id])
  expect(await on('2025-06-21')).toEqual([])
})
