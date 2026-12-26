import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, minutesUntil, WAIT, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { relativeIn, startAlone } from '../support/circles'
import { minutesPass } from '../support/letter-drafts'
import { has, sendLetter } from '../support/letters'
import {
  createMemory,
  memoriesOf,
  put,
  putsIn,
  seeCircleMemories,
  seeMemory,
  seeMemorySharing,
  shareMemory,
} from '../support/memories'
import { must } from '../support/people'
import { BAD, found, NOT_FOUND, postOf, report } from '../support/safety'
import {
  changePost,
  joins,
  seePost,
  seePostSharing,
  seesIn,
  seeTimeline,
  sharePost,
  sharePostWith,
  unsharePost,
  writes,
} from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('27.1 What was only one’s own waits ten minutes before a circle can see it. An ordinary post made straight into a circle doesn’t.', async () => {
  const { world, arjun, meera, circle } = family
  const diary = await writes(arjun.call, 'From my diary')
  const memory = must(await createMemory(arjun.call, { title: 'My first job' }))
  must(await sharePost(arjun.call, diary, circle))
  must(await shareMemory(arjun.call, memory.id, circle))
  await writes(arjun.call, 'Good morning', [circle])
  await world.settle()
  expect(await seesIn(meera.call, circle)).toEqual(['Good morning'])
  expect(await seeMemory(meera.call, memory.id)).toEqual(NOT_FOUND)

  await minutesPass(world, WAIT - 1)
  expect(await seesIn(meera.call, circle)).toEqual(['Good morning'])
  await waitIsOver(world)
  expect(await seesIn(meera.call, circle)).toEqual(expect.arrayContaining(['Good morning', 'From my diary', 'memory']))
  must(await seeMemory(meera.call, memory.id))
})

it('27.2 Whatever is for a child, or holds something that is, waits wherever it is shared.', async () => {
  const { world, arjun, meera, circle, childId } = family
  const forChildId = childId
  const post = await writes(meera.call, 'Her first tooth', [circle], { forChildId })
  const drawing = await writes(meera.call, 'Her drawing', [], { forChildId })
  const memory = { title: 'Her year', circleIds: [circle.id], things: [put('post', drawing)] }
  const { id: memoryId } = must(await createMemory(meera.call, memory))
  must(await sendLetter(meera.call, circle, { to: { personId: arjun.id }, text: 'From both of us', forChildId }))
  await world.settle()
  expect(await seePost(arjun.call, post)).toEqual(NOT_FOUND)
  expect(await seeMemory(arjun.call, memoryId)).toEqual(NOT_FOUND)
  expect(await has(arjun.call)).toEqual({ letters: [], coming: 0 })

  await waitIsOver(world)
  must(await seePost(arjun.call, post))
  must(await seeMemory(arjun.call, memoryId))
  expect(await has(arjun.call)).toEqual({ letters: ['From both of us'], coming: 0 })
})

it('27.3 Its author sees until when they can stop it, and nobody else can tell that anything is coming.', async () => {
  const { world, arjun, meera, circle } = family
  const postId = await writes(arjun.call, 'We are moving')
  const memoryId = must(await createMemory(arjun.call, { title: 'The new flat' })).id
  const before = await found(meera.call, circle)
  must(await sharePost(arjun.call, postId, circle))
  must(await shareMemory(arjun.call, memoryId, circle))
  await world.settle()

  for (const { waits = [] } of [must(await seePost(arjun.call, postId)), must(await seeMemory(arjun.call, memoryId))]) {
    expect(waits.map(({ circleId }) => circleId)).toEqual([circle.id])
    expect(minutesUntil(waits[0]?.opensAt)).toBeGreaterThan(WAIT - 1)
    expect(minutesUntil(waits[0]?.opensAt)).toBeLessThanOrEqual(WAIT + 0.1)
  }
  expect(await found(meera.call, circle)).toBe(before)
  expect(await report(meera.call, postOf(postId))).toEqual(NOT_FOUND)

  await waitIsOver(world)
  expect(must(await seePost(arjun.call, postId))).not.toHaveProperty('waits')
  expect(must(await seePost(meera.call, postId))).not.toHaveProperty('waits')
})

it('27.4 What is stopped in time was never seen by anybody and leaves no trace. Sharing it again waits again.', async () => {
  const { world, arjun, meera, circle } = family
  const postId = await writes(arjun.call, 'I am so angry')
  const before = await found(meera.call, circle)
  must(await sharePost(arjun.call, postId, circle))
  await world.settle()
  expect(await found(meera.call, circle)).toBe(before)
  must(await unsharePost(arjun.call, postId, circle))
  await world.settle()
  expect(must(await seePost(arjun.call, postId)).circles).toEqual([])

  must(await sharePost(arjun.call, postId, circle))
  await world.settle()
  expect(minutesUntil(must(await seePost(arjun.call, postId)).waits?.[0]?.opensAt)).toBeGreaterThan(WAIT - 1)
  must(await unsharePost(arjun.call, postId, circle))
  await waitIsOver(world)
  expect(await seesIn(meera.call, circle)).toEqual([])
})

it('27.5 Changing it while it waits begins the wait anew. So does changing what is for a child, or making what is already shared be for one.', async () => {
  const { world, arjun, meera, circle, childId } = family
  const secret = await writes(meera.call, 'The surprise')
  const shared = await writes(meera.call, 'At the zoo', [circle])
  must(await sharePost(meera.call, secret, circle))
  await world.settle()
  must(await seePost(arjun.call, shared))

  await minutesPass(world, WAIT - 1)
  must(await changePost(meera.call, secret, { text: 'The surprise party' }))
  must(await changePost(meera.call, shared, { forChildId: childId }))
  await world.settle()
  await minutesPass(world, 2)
  for (const postId of [secret, shared]) expect.soft(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)

  await waitIsOver(world)
  for (const postId of [secret, shared]) must(await seePost(arjun.call, postId))
  must(await changePost(meera.call, shared, { text: 'At the zoo, with a tiger' }))
  await world.settle()
  expect(await seePost(arjun.call, shared)).toEqual(NOT_FOUND)
})

it('27.6 It is checked while it waits, so that costs no more time. What the check holds never opens.', async () => {
  const { world, arjun, meera, circle } = family
  const [fine, held] = [await writes(arjun.call, 'Our garden'), await writes(arjun.call, `This ${BAD}`)]
  for (const postId of [fine, held]) must(await sharePost(arjun.call, postId, circle))
  await world.settle()
  expect(world.safety.asked.map(({ content }) => content)).toContain('Our garden')
  const seen = must(await seePost(arjun.call, fine))
  expect(seen).not.toHaveProperty('check')
  expect(seen.waits).toHaveLength(1)

  // Nothing has to happen at that moment: it opens although no work was done since.
  await minutesPass(world, WAIT + 1)
  must(await seePost(meera.call, fine))
  expect(await seePost(meera.call, held)).toEqual(NOT_FOUND)
})

it('27.7 Before something is shared, its owner can see who would see it, whether a child is in it and when it opens. Asking shares nothing.', async () => {
  const { world, arjun, meera, appa, circle, childId } = family
  const postId = await writes(meera.call, 'Her song', [], { forChildId: childId })
  const memoryId = must(await createMemory(meera.call, { title: 'Songs', things: [put('post', postId)] })).id
  const plain = await writes(meera.call, 'My own')
  for (const [seen, hasChild] of [
    [must(await seePostSharing(meera.call, postId, circle)), true],
    [must(await seeMemorySharing(meera.call, memoryId, circle)), true],
    [must(await seePostSharing(meera.call, plain, circle)), false],
  ] as const) {
    expect(seen.people.map(({ personId }) => personId).toSorted()).toEqual([arjun.id, appa.id].toSorted())
    expect(seen).toMatchObject({ hasChild, isShared: false })
    expect(minutesUntil(seen.opensAt ?? '')).toBeGreaterThan(WAIT - 1)
  }
  await waitIsOver(world)
  expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
  expect(must(await seePost(meera.call, postId)).circles).toEqual([])
})

it('27.8 A yes counts only for the people it was shown with. When somebody has joined since, they are asked again.', async () => {
  const { world, arjun, circle } = family
  const postId = await writes(arjun.call, 'Only for us three')
  const { mark } = must(await seePostSharing(arjun.call, postId, circle))
  const kavya = await relativeIn(world, circle, 'Kavya')
  expect(await sharePostWith(arjun.call, postId, circle, mark)).toEqual({ ok: false, error: 'look_again' })
  expect(must(await seePost(arjun.call, postId)).circles).toEqual([])

  const again = must(await seePostSharing(arjun.call, postId, circle))
  expect(again.people.map(({ personId }) => personId)).toContain(kavya.id)
  must(await sharePostWith(arjun.call, postId, circle, again.mark))
})

it('27.15 Somebody can keep a thing from a circle for themselves. Nobody learns of it, it goes no further, and it is gone when they may no longer see it.', async () => {
  const { world, arjun, meera, circle } = family
  const postId = await writes(arjun.call, 'The recipe', [circle])
  await world.settle()
  const before = await found(arjun.call, circle)
  const kept = must(await createMemory(meera.call, { title: 'For my own kitchen', things: [put('post', postId)] }))
  expect(memoriesOf(must(await seeTimeline(meera.call)))).toMatchObject([{ private: true, memory: { id: kept.id } }])
  expect(await found(arjun.call, circle)).toBe(before)

  const cousins = must(await startAlone(meera.call, 'Cousins'))
  const suresh = await relativeIn(world, cousins, 'Suresh')
  must(await shareMemory(meera.call, kept.id, cousins))
  await waitIsOver(world)
  expect(must(await seeCircleMemories(suresh.call, cousins)).items).toHaveLength(1)
  expect(must(await seeMemory(suresh.call, kept.id)).things).toEqual([])
  await joins(world, circle, suresh)
  expect(putsIn(must(await seeMemory(suresh.call, kept.id)))).toEqual([put('post', postId)])

  must(await unsharePost(arjun.call, postId, circle))
  expect(must(await seeMemory(meera.call, kept.id)).things).toEqual([])
})
