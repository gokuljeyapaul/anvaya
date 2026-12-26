import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { asks, tells } from '../support/conversations'
import { leaveCircle, relativeIn, removeMember, startAlone } from '../support/circles'
import { has, sendLetter } from '../support/letters'
import { seeMedia, sends } from '../support/media'
import { jpeg } from '../support/made/jpeg'
import { createMemory, put, seeMemory, seeMemorySharing, shareMemoryWith, unshareMemory } from '../support/memories'
import { must } from '../support/people'
import { block, DOUBTFUL, NOT_FOUND } from '../support/safety'
import type { Checked } from '../support/safety'
import {
  changePost,
  joins,
  seePost,
  seePostSharing,
  seesIn,
  sharePost,
  sharePostWith,
  unsharePost,
  writes,
} from '../support/timelines'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const LOOK_AGAIN = { ok: false, error: 'look_again' }

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})

describe('a yes that comes a second time, as from a phone that tries again', () => {
  it('doesn’t share a post anew after it was stopped', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    const { mark } = must(await seePostSharing(arjun.call, postId, circle))
    must(await sharePostWith(arjun.call, postId, circle, mark))
    must(await unsharePost(arjun.call, postId, circle))
    const again = await sharePostWith(arjun.call, postId, circle, mark)
    await waitIsOver(world)
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
    expect(again).toEqual(LOOK_AGAIN)
  })

  it('doesn’t share a memory anew after it was stopped', async () => {
    const { world, arjun, meera, circle } = family
    const { id } = must(await createMemory(arjun.call, { title: 'Summer' }))
    const { mark } = must(await seeMemorySharing(arjun.call, id, circle))
    must(await shareMemoryWith(arjun.call, id, circle, mark))
    must(await unshareMemory(arjun.call, id, circle))
    await shareMemoryWith(arjun.call, id, circle, mark)
    await waitIsOver(world)
    expect(await seeMemory(meera.call, id)).toEqual(NOT_FOUND)
  })
})

describe('what is for a child', () => {
  it('makes a memory that is open wait, when it comes to be for one while it is in there', async () => {
    const { world, arjun, meera, circle, childId } = family
    const postId = await writes(meera.call, 'Her song')
    const { id } = must(
      await createMemory(meera.call, { title: 'Summer', things: [put('post', postId)], circleIds: [circle.id] }),
    )
    await world.settle()
    must(await changePost(meera.call, postId, { forChildId: childId }))
    expect(must(await seeMemorySharing(meera.call, id, circle))).toMatchObject({ hasChild: true })
    expect(await seeMemory(arjun.call, id)).toEqual(NOT_FOUND)
  })

  it('makes a memory wait too when it is a question in the child’s name', async () => {
    const { world, arjun, meera, appa, circle, childId } = family
    const thread = await asks(meera, circle, appa, 'Why is the sea salty?', childId)
    // A question for a child waits as well, so nobody can answer it before.
    await waitIsOver(world)
    await tells(appa, meera, thread)
    await waitIsOver(world)
    const [question] = must(await meera.call('seeThread', { threadId: thread.id })).turns
    const { id } = must(
      await createMemory(meera.call, {
        title: 'Summer',
        things: [put('turn', question?.id ?? '')],
        circleIds: [circle.id],
      }),
    )
    await world.settle()
    expect(must(await seeMemorySharing(meera.call, id, circle))).toMatchObject({ hasChild: true })
    expect(await seeMemory(arjun.call, id)).toEqual(NOT_FOUND)
  })
})

it('whoever changed it while it waited hears why it is held, since nobody has seen it', async () => {
  const { world, arjun, circle } = family
  const postId = await writes(arjun.call, 'My diary')
  must(await sharePost(arjun.call, postId, circle))
  await world.settle()
  must(await changePost(arjun.call, postId, { text: `My ${DOUBTFUL}` }))
  await world.settle()
  const fresh = await writes(arjun.call, `My ${DOUBTFUL}`)
  must(await sharePost(arjun.call, fresh, circle))
  await world.settle()
  const { check } = must(await seePost(arjun.call, fresh)) as Checked
  expect(check?.about).toBe('threats')
  expect(must(await seePost(arjun.call, postId))).toMatchObject({ check })
})

describe('somebody who comes or goes in between', () => {
  it('and was blocked, or left, never hears of it', async () => {
    const { world, arjun, meera, appa, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    must(await block(meera.call, arjun))
    must(await leaveCircle(appa.call, circle))
    const [hers, his] = [await watches(meera.call), await watches(appa.call)]
    await waitIsOver(world)
    for (const hears of [hers, his]) expect(await hears()).toMatchObject(NOTHING)
    for (const { call } of [meera, appa]) expect(await seePost(call, postId)).toEqual(NOT_FOUND)
  })

  it('and joins, sees nothing before it opens', async () => {
    const { world, arjun, circle } = family
    must(await sharePost(arjun.call, await writes(arjun.call, 'My diary'), circle))
    const suresh = await relativeIn(world, circle, 'Suresh')
    const hears = await watches(suresh.call)
    expect(await seesIn(suresh.call, circle)).toEqual([])
    await waitIsOver(world)
    expect(await seesIn(suresh.call, circle)).toEqual(['My diary'])
    expect((await hears()).hasNew).toBe(true)
  })

  it('and comes back, finds that nothing they had waiting has opened', async () => {
    const { world, arjun, meera, circle } = family
    must(await sharePost(meera.call, await writes(meera.call, 'My diary'), circle))
    must(await removeMember(arjun.call, circle, meera.id))
    await world.db.query('update circle_member set removed_at = null where person_id = $1', [meera.id])
    await waitIsOver(world)
    expect(await seesIn(arjun.call, circle)).toEqual([])
  })

  it('and was to get a letter for a child, never gets it once its sender was taken out', async () => {
    const { world, arjun, meera, appa, circle, childId } = family
    const hears = await watches(appa.call)
    must(await sendLetter(meera.call, circle, { to: { personId: appa.id }, text: 'Hers', forChildId: childId }))
    must(await removeMember(arjun.call, circle, meera.id))
    expect((await hears()).gone).toEqual([])
    await waitIsOver(world)
    expect(await has(appa.call)).toEqual({ letters: [], coming: 0 })
  })
})

it('a picture that was linked to in one circle ends there, and still opens in the other', async () => {
  const { world, arjun, meera, appa, circle } = family
  const cousins = must(await startAlone(arjun.call, 'Cousins'))
  await joins(world, cousins, appa)
  const mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  const postId = await writes(arjun.call, 'Look', [circle, cousins], { mediaIds: [mediaId] })
  await world.settle()
  const link = must(await seeMedia(meera.call, mediaId)).url ?? ''
  expect(await world.files.open(link)).not.toBeNull()
  must(await unsharePost(arjun.call, postId, circle))
  await world.settle()
  expect(await world.files.open(link)).toBeNull()
  const his = must(await seeMedia(appa.call, mediaId)).url ?? ''
  expect(await world.files.open(his)).not.toBeNull()
})
