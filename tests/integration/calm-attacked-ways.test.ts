import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, seeChanges, WAIT, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { openView, VIEW_OPEN } from '../support/children'
import { leaveCircle, newPerson, relativeIn, removeMember, send, startAlone } from '../support/circles'
import { minutesPass } from '../support/letter-drafts'
import { changeMemory, createMemory, put, seeMemorySharing, shareMemoryWith } from '../support/memories'
import { allowChild } from '../support/parents'
import { must } from '../support/people'
import { block, found, NOT_FOUND } from '../support/safety'
import {
  changePost,
  deletePost,
  seePost,
  seePostSharing,
  seesIn,
  sharePost,
  sharePostWith,
  unsharePost,
  writes,
} from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const LOOK_AGAIN = { ok: false, error: 'look_again' }
const SIGN_IN = { ok: false, error: 'sign_in_required' }

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})

describe('seeing who would see it', () => {
  it('is only for its owner, and only for a circle they are in', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    const theirs = must(await startAlone((await newPerson(world, 'Stranger')).call, 'Others'))
    expect(await seePostSharing(meera.call, postId, circle)).toEqual(NOT_FOUND)
    expect(await seePostSharing(arjun.call, postId, theirs)).toEqual(NOT_FOUND)
    expect(await seePostSharing(arjun.call, crypto.randomUUID(), circle)).toEqual(NOT_FOUND)
    expect(await seePostSharing(world.browser(), postId, circle)).toEqual(SIGN_IN)
    must(await seePostSharing(arjun.call, postId, circle))
  })

  it('says nothing about somebody who has blocked them', async () => {
    const { arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    const { people } = must(await seePostSharing(arjun.call, postId, circle))
    must(await block(meera.call, arjun))
    expect(must(await seePostSharing(arjun.call, postId, circle)).people).toEqual(people)
  })
})

describe('a mark', () => {
  it('is only for that person, that thing and that circle, and can’t be left out', async () => {
    const { arjun, meera, circle } = family
    const cousins = must(await startAlone(arjun.call, 'Cousins'))
    const [one, other] = [await writes(arjun.call, 'One'), await writes(arjun.call, 'Other')]
    const hers = await writes(meera.call, 'Hers')
    const { mark } = must(await seePostSharing(arjun.call, one, circle))
    expect(await sharePostWith(arjun.call, other, circle, mark)).toEqual(LOOK_AGAIN)
    expect(await sharePostWith(arjun.call, one, cousins, mark)).toEqual(LOOK_AGAIN)
    expect(await sharePostWith(meera.call, hers, circle, mark)).toEqual(LOOK_AGAIN)
    const { id: memoryId } = must(await createMemory(arjun.call, { title: 'One' }))
    expect(await shareMemoryWith(arjun.call, memoryId, circle, mark)).toEqual(LOOK_AGAIN)
    const without = await send(arjun.call, 'sharePost', { postId: one, circleId: circle.id })
    expect(without).toEqual({ ok: false, error: 'invalid_request' })
    must(await sharePostWith(arjun.call, one, circle, mark))
  })

  it('counts no more once the thing is for a child, or somebody else has taken a place', async () => {
    const { world, arjun, meera, appa, circle, childId } = family
    const postId = await writes(meera.call, 'My diary')
    const before = must(await seePostSharing(meera.call, postId, circle)).mark
    must(await changePost(meera.call, postId, { forChildId: childId }))
    expect(await sharePostWith(meera.call, postId, circle, before)).toEqual(LOOK_AGAIN)

    // As many people as before, and not the same.
    const { mark } = must(await seePostSharing(meera.call, postId, circle))
    must(await removeMember(arjun.call, circle, appa.id))
    await relativeIn(world, circle, 'Suresh')
    expect(await sharePostWith(meera.call, postId, circle, mark)).toEqual(LOOK_AGAIN)
  })

  it('is refused for a stranger’s thing just as if there were no such thing', async () => {
    const { arjun, meera, circle } = family
    const { mark } = must(await seePostSharing(arjun.call, await writes(arjun.call, 'One'), circle))
    const private_ = await writes(arjun.call, 'My diary')
    for (const postId of [private_, crypto.randomUUID()]) {
      expect(await sharePostWith(meera.call, postId, circle, mark)).toEqual(NOT_FOUND)
    }
  })
})

describe('while something waits', () => {
  it('sharing it again, however often, neither shortens nor lengthens it', async () => {
    const { arjun, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    const { waits } = must(await seePost(arjun.call, postId))
    expect(waits).toHaveLength(1)
    for (let time = 0; time < 3; time += 1) must(await sharePostWith(arjun.call, postId, circle, 'anything'))
    expect(must(await seePost(arjun.call, postId)).waits).toEqual(waits)
  })

  it('a second circle waits too, since nobody can see it yet', async () => {
    const { world, arjun, circle } = family
    const cousins = must(await startAlone(arjun.call, 'Cousins'))
    const suresh = await relativeIn(world, cousins, 'Suresh')
    const postId = await writes(arjun.call, 'My diary')
    for (const home of [circle, cousins]) must(await sharePost(arjun.call, postId, home))
    await world.settle()
    expect(must(await seePost(arjun.call, postId)).waits).toHaveLength(2)
    expect(await seePost(suresh.call, postId)).toEqual(NOT_FOUND)
  })

  it('whoever sees it in one circle isn’t told that it is on its way to another', async () => {
    const { world, arjun, meera, circle, childId } = family
    const cousins = must(await startAlone(meera.call, 'Cousins'))
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      cousins.id,
      arjun.id,
    ])
    must(await allowChild(meera.call, childId, cousins))
    const postId = await writes(meera.call, 'Her song', [circle], { forChildId: childId })
    await waitIsOver(world)
    must(await sharePost(meera.call, postId, cousins))
    await world.settle()
    const seen = must(await seePost(arjun.call, postId))
    expect(seen).not.toHaveProperty('waits')
    expect(JSON.stringify(seen)).not.toContain(cousins.id)
    expect(must(await seePost(meera.call, postId)).waits).toMatchObject([{ circleId: cousins.id }])
  })

  it('nobody else can find it out by trying to use it', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    // Meera runs the circle as well, so she could take it out if it were there.
    expect(await send(meera.call, 'takeOutPost', { circleId: circle.id, postId })).toEqual(NOT_FOUND)
    expect(await deletePost(meera.call, postId)).toEqual(NOT_FOUND)
    const { id } = must(await createMemory(meera.call, { title: 'Mine' }))
    const puts = (what: string) => changeMemory(meera.call, id, { title: 'Mine', things: [put('post', what)] })
    const known = await puts(postId)
    expect(known).toEqual(await puts(crypto.randomUUID()))
    expect(known.ok).toBe(false)
  })

  it('nobody gets an email about it, and none ever comes for what was stopped', async () => {
    const { world, arjun, circle } = family
    const sent = world.email.sent.length
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    await world.tick()
    must(await unsharePost(arjun.call, postId, circle))
    await waitIsOver(world)
    expect(world.email.sent).toHaveLength(sent)
  })

  it('it never opens once its author has left, or was taken out', async () => {
    const { world, arjun, meera, appa, circle } = family
    const [one, other] = [await writes(meera.call, 'From Meera'), await writes(appa.call, 'From Raman')]
    must(await sharePost(meera.call, one, circle))
    must(await sharePost(appa.call, other, circle))
    must(await leaveCircle(meera.call, circle))
    must(await removeMember(arjun.call, circle, appa.id))
    await waitIsOver(world)
    expect(await seesIn(arjun.call, circle)).toEqual([])
  })

  it('a child’s picture isn’t shown a moment early by what is private in a memory', async () => {
    const { world, arjun, meera, circle, childId } = family
    const { id: memoryId } = must(await createMemory(meera.call, { title: 'Summer', circleIds: [circle.id] }))
    await world.settle()
    const postId = await writes(meera.call, 'Her song', [], { forChildId: childId })
    must(await changeMemory(meera.call, memoryId, { title: 'Summer', things: [put('post', postId)] }))
    await world.settle()
    expect(await found(arjun.call, circle)).not.toContain(postId)
    await waitIsOver(world)
    // The memory is open again, and what is in it is still only hers.
    expect(must(await seeMemorySharing(meera.call, memoryId, circle))).toMatchObject({ hasChild: true, isShared: true })
    expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
  })
})

describe('asking what has changed', () => {
  it('is only for somebody with an account, and not for a phone in a child’s hand', async () => {
    const { world, meera, childId } = family
    expect(await seeChanges(world.browser())).toEqual(SIGN_IN)
    must(await openView(meera.call, childId))
    expect(await seeChanges(meera.call)).toEqual(VIEW_OPEN)
  })

  it('takes nothing strange for a place to go on from', async () => {
    const { meera, arjun, circle } = family
    for (const since of ['', '0', '-1', "' or 1=1 --", '99999999999999999999', 'null', '٣']) {
      expect(await seeChanges(meera.call, since), since).toMatchObject({ ok: true, data: { startAnew: true } })
    }
    // What somebody else was given tells nothing about them.
    const postId = await writes(arjun.call, 'Mine')
    const { next } = must(await seeChanges(arjun.call))
    must(await deletePost(arjun.call, postId))
    expect(JSON.stringify(must(await seeChanges(meera.call, next)))).not.toContain(postId)
    expect(circle.id).toBeTruthy()
  })

  it('names nothing that can still be seen in another circle, and nothing that is back', async () => {
    const { world, arjun, meera, circle } = family
    const cousins = must(await startAlone(arjun.call, 'Cousins'))
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      cousins.id,
      meera.id,
    ])
    const [both, back] = [
      await writes(arjun.call, 'Both', [circle, cousins]),
      await writes(arjun.call, 'Back', [circle]),
    ]
    must(await sharePost(arjun.call, back, cousins))
    must(await unsharePost(arjun.call, back, cousins))
    await world.settle()
    const hears = await watches(meera.call)
    must(await unsharePost(arjun.call, both, circle))
    expect((await hears()).gone).toEqual([])
    must(await unsharePost(arjun.call, both, cousins))
    expect((await hears()).gone).toEqual([{ kind: 'post', id: both }])
  })

  it('misses nothing when it asks at the same time as something ends, and says it once', async () => {
    const { world, arjun, meera, circle } = family
    const posts: string[] = []
    for (const text of ['One', 'Two', 'Three']) posts.push(await writes(arjun.call, text, [circle]))
    await world.settle()
    const hears = await watches(meera.call)
    const heard: string[] = []
    for (const postId of posts) {
      const [said] = await Promise.all([hears(), unsharePost(arjun.call, postId, circle)])
      heard.push(...said.gone.map(({ id }) => id))
    }
    heard.push(...(await hears()).gone.map(({ id }) => id))
    expect(heard.toSorted()).toEqual(posts.toSorted())
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('tells nobody anything about a stop, not even at the end of the wait', async () => {
    const { world, arjun, meera, circle } = family
    const hears = await watches(meera.call)
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await minutesPass(world, WAIT - 1)
    must(await deletePost(arjun.call, postId))
    await waitIsOver(world)
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('keeps nothing for more than a day', async () => {
    const { world, arjun, circle } = family
    const kept = async () => (await world.db.query('select 1 from change')).rows.length
    const postId = await writes(arjun.call, 'News', [circle])
    await world.settle()
    must(await unsharePost(arjun.call, postId, circle))
    expect(await kept()).toBeGreaterThan(0)
    await minutesPass(world, 24 * 60 + 1)
    await world.tick()
    expect(await kept()).toBe(0)
  })
})
