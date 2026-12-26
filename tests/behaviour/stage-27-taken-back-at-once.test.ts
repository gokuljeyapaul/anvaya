import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, drops, NOTHING, seeChanges, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { removeChild } from '../support/children'
import { leaveCircle, PASSWORD, removeMember } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { jpeg } from '../support/made/jpeg'
import { seeMedia, sends } from '../support/media'
import { createMemory, deleteMemory, put, seeMemory } from '../support/memories'
import { ask, must } from '../support/people'
import { BAD, block, found, NOT_FOUND, postOf, report } from '../support/safety'
import { changePost, deletePost, seePost, sharePost, unsharePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

const picturePost = async ({ world, arjun, circle }: CalmFamily) => {
  const mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  const postId = await writes(arjun.call, 'By the sea', [circle], { mediaIds: [mediaId] })
  await world.settle()
  return { mediaId, postId }
}

it('27.9 What is taken back is gone at once, for everybody and everywhere it could be found.', async () => {
  const { world, arjun, meera, appa, circle } = family
  const before = await found(meera.call, circle)
  const { mediaId, postId } = await picturePost(family)
  const things = [put('post', postId)]
  const { id: memoryId } = must(await createMemory(meera.call, { title: 'Summer', circleIds: [circle.id], things }))
  await world.settle()
  must(await deleteMemory(meera.call, must(await createMemory(meera.call, { title: 'Mine', things })).id))
  must(await unsharePost(arjun.call, postId, circle))

  for (const { call } of [meera, appa]) {
    expect(await seePost(call, postId)).toEqual(NOT_FOUND)
    expect(await seeMedia(call, mediaId)).toEqual(NOT_FOUND)
    expect(must(await seeMemory(call, memoryId)).things).toEqual([])
    expect(await report(call, postOf(postId))).toEqual(NOT_FOUND)
    expect(await found(call, circle)).not.toContain(postId)
  }
  must(await deleteMemory(meera.call, memoryId))
  expect(await found(meera.call, circle)).toBe(before)
})

it('27.10 A link to a file that somebody got before stops working too, once they may no longer open it. Whoever still may just asks again.', async () => {
  const { world, arjun, meera, appa, circle } = family
  const opened = async ({ call }: Someone, mediaId: string) => must(await seeMedia(call, mediaId)).url ?? ''
  const plays = async (url: string) => (await world.files.open(url)) !== null
  const ways: Record<string, (made: { postId: string; mediaId: string }) => Promise<unknown>> = {
    'taken back': ({ postId }) => unsharePost(arjun.call, postId, circle),
    deleted: ({ postId }) => deletePost(arjun.call, postId),
    'closed by reports': async ({ postId }) => {
      must(await report(meera.call, postOf(postId)))
      return report(appa.call, postOf(postId))
    },
    'and she was removed': () => removeMember(arjun.call, circle, meera.id),
  }
  for (const [way, act] of Object.entries(ways)) {
    const made = await picturePost(family)
    const link = await opened(meera, made.mediaId)
    expect(await plays(link), way).toBe(true)
    must((await act(made)) as never)
    await world.settle()
    expect.soft(await plays(link), way).toBe(false)
    expect.soft(await seeMedia(meera.call, made.mediaId), way).toEqual(NOT_FOUND)
    if (way === 'taken back') expect.soft(await plays(await opened(arjun, made.mediaId)), way).toBe(true)
  }
})

it('27.11 An open screen hears at once what it may show no longer. Never why, never who, and nothing it couldn’t see before.', async () => {
  const { world, arjun, meera, circle } = family
  const [shared, own] = [await writes(arjun.call, 'Our news', [circle]), await writes(arjun.call, 'My diary')]
  await world.settle()
  const hears = await watches(meera.call)
  must(await unsharePost(arjun.call, shared, circle))
  must(await deletePost(arjun.call, own))
  const said = await hears()
  expect(said).toMatchObject({ startAnew: false, gone: [{ kind: 'post', id: shared }] })
  expect(Object.keys(said).toSorted()).toEqual(['askAgainInSeconds', 'gone', 'hasNew', 'live', 'next', 'startAnew'])
  expect(said.live).toBeTypeOf('boolean')
  expect(said.gone.map((one) => Object.keys(one).toSorted())).toEqual([['id', 'kind']])
  expect(JSON.stringify(said)).not.toContain(arjun.id)
  expect(await hears()).toMatchObject(NOTHING)
})

it('27.12 It hears that there is something new, and nothing at all of what waits, is held or was stopped.', async () => {
  const { world, arjun, meera, circle } = family
  const hears = await watches(meera.call)
  const [waiting, stopped] = [await writes(arjun.call, 'Our secret'), await writes(arjun.call, 'So angry')]
  must(await sharePost(arjun.call, waiting, circle))
  must(await sharePost(arjun.call, stopped, circle))
  await writes(arjun.call, `This ${BAD}`, [circle])
  await world.settle()
  must(await unsharePost(arjun.call, stopped, circle))
  await world.tick()
  expect(await hears()).toMatchObject(NOTHING)

  await waitIsOver(world)
  expect(await hears()).toMatchObject({ startAnew: false, gone: [], hasNew: true })
  await world.tick()
  expect(await hears()).toMatchObject(NOTHING)
  await writes(arjun.call, 'Good morning', [circle])
  await world.settle()
  expect(await hears()).toMatchObject({ gone: [], hasNew: true })
})

it('27.13 A screen that was away for more than a day is told to clear everything and to start anew.', async () => {
  const { world, arjun, meera, circle } = family
  const first = must(await seeChanges(meera.call))
  expect(first).toMatchObject({ startAnew: true, gone: [], hasNew: false })
  const postId = await writes(arjun.call, 'Our news', [circle])
  await world.settle()
  must(await unsharePost(arjun.call, postId, circle))
  world.minutesLater(25 * 60)
  const later = must(await seeChanges(meera.call, first.next))
  expect(later).toMatchObject({ startAnew: true, gone: [], hasNew: false })
  expect(must(await seeChanges(meera.call, later.next))).toMatchObject(NOTHING)
})

/** Each makes something that Meera sees, and then ends that. Gives back what has to go from her screen. */
const ENDINGS: Record<string, (family: CalmFamily, postId: string) => Promise<{ gone?: string; done: unknown }>> = {
  'it is taken back': async ({ arjun, circle }, postId) => ({ done: await unsharePost(arjun.call, postId, circle) }),
  'it is deleted': async ({ arjun }, postId) => ({ done: await deletePost(arjun.call, postId) }),
  'it was changed, and is held': async ({ arjun }, postId) => ({
    done: await changePost(arjun.call, postId, { text: `This ${BAD}` }),
  }),
  'she reports it': async ({ meera }, postId) => ({ done: await report(meera.call, postOf(postId)) }),
  'somebody else reports it, and it is serious': async ({ appa }, postId) => ({
    done: await report(appa.call, postOf(postId), 'child_sexual'),
  }),
  'she blocks its author': async ({ arjun, meera }) => ({ done: await block(meera.call, arjun) }),
  'it is taken out of the circle': async ({ world, arjun, appa, circle }) => {
    const gone = await writes(appa.call, 'From Raman', [circle])
    await world.settle()
    must(await seePost(family.meera.call, gone))
    return { gone, done: await arjun.call('takeOutPost', { circleId: circle.id, postId: gone }) }
  },
  'she is removed': async ({ arjun, meera, circle }) => ({ done: await removeMember(arjun.call, circle, meera.id) }),
  'she leaves': async ({ meera, circle }) => ({ done: await leaveCircle(meera.call, circle) }),
  'the circle closes': async ({ arjun, circle }) => ({
    done: await closeCircle(arjun.call, circle, circle.name, { password: PASSWORD }),
  }),
  'its author closes their account': async ({ appa, world, circle }) => {
    const gone = await writes(appa.call, 'From Raman', [circle])
    await world.settle()
    return { gone, done: await closeAccount(appa.call, { password: PASSWORD }) }
  },
  'whoever told a story deletes it': async ({ world, arjun, appa, meera, circle }) => {
    const question = { kind: 'text', text: 'What did you see?' } as const
    const asked = { circleId: circle.id, tellerId: appa.id, question, withoutJoining: false }
    const { thread } = must(await ask(arjun.call, asked))
    const said = { kind: 'text', text: 'The sea' } as const
    const story = must(await appa.call('reply', { threadId: thread.id, said }))
    await world.settle()
    must(await arjun.call('confirmSpeaker', { turnId: story.id }))
    must(await meera.call('seeThread', { threadId: thread.id }))
    return { gone: story.id, done: await appa.call('deleteTurn', { turnId: story.id }) }
  },
}

it('27.14 Whatever ends what somebody can see, their open screens hear of it.', async () => {
  for (const [way, end] of Object.entries(ENDINGS)) {
    family = await calmFamily()
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'Our news', [circle])
    await world.settle()
    must(await seePost(meera.call, postId))
    const hears = await watches(meera.call)
    const { gone = postId, done } = await end(family, postId)
    must(done as never)
    expect.soft(drops(await hears(), gone), way).toBe(true)
  }
  // A child's name goes from every screen with the profile, though the post stays its author's.
  family = await calmFamily()
  const { world, arjun, meera, circle, childId } = family
  await writes(meera.call, 'Her song', [circle], { forChildId: childId })
  await waitIsOver(world)
  const hears = await watches(arjun.call)
  must(await removeChild(meera.call, childId))
  expect(await hears()).toMatchObject({ startAnew: true })
})
