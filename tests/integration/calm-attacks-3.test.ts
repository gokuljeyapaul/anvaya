import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, WAIT, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { updateChild } from '../support/children'
import { leaveCircle, removeMember, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { asks, renames, seeThread, tells } from '../support/conversations'
import { minutesPass } from '../support/letter-drafts'
import {
  changeMemory,
  createMemory,
  put,
  seeMemory,
  seeMemorySharing,
  shareMemory,
  shareMemoryWith,
} from '../support/memories'
import { must } from '../support/people'
import { block, DOUBTFUL, NOT_FOUND, unblock } from '../support/safety'
import type { Checked } from '../support/safety'
import {
  changePost,
  joins,
  seePost,
  seePostSharing,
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
const asksForHer = () => asks(family.meera, family.circle, family.arjun, 'Why is the sea salty?', family.childId)
const emailsWith = (words: string) => family.world.email.sent.filter(({ text }) => text.includes(words))

describe('a question for a child, while it waits', () => {
  it('and is blocked by whoever was asked, stays unheard of when the wait is over', async () => {
    const { world, arjun, meera } = family
    const thread = await asksForHer()
    await world.settle()
    must(await block(arjun.call, meera))
    const hears = await watches(arjun.call)
    await waitIsOver(world)
    expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
    expect(await hears()).toMatchObject(NOTHING)
    expect(emailsWith(thread.id)).toEqual([])
  })

  it('can still be stopped by who asked, after they blocked whoever was asked', async () => {
    const { world, arjun, meera } = family
    const thread = await asksForHer()
    await world.settle()
    must(await block(meera.call, arjun))
    must(await meera.call('deleteTurn', { turnId: thread.turns[0]?.id ?? '' }))
    await waitIsOver(world)
    expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
    expect(emailsWith(thread.id)).toEqual([])
  })

  it('is not lost when they are let in again after a block', async () => {
    const { world, arjun, meera } = family
    const thread = await asksForHer()
    await world.settle()
    must(await block(arjun.call, meera))
    must(await unblock(arjun.call, meera))
    await waitIsOver(world)
    must(await seeThread(arjun.call, thread))
    expect(emailsWith(thread.id)).toHaveLength(1)
  })

  it('and whoever was asked is taken out, never hears of it', async () => {
    const { world, arjun, meera, appa, circle, childId } = family
    const thread = await asks(meera, circle, appa, 'Why is the sea salty?', childId)
    await world.settle()
    must(await removeMember(arjun.call, circle, appa.id))
    const hears = await watches(appa.call)
    await waitIsOver(world)
    expect(await seeThread(appa.call, thread)).toEqual(NOT_FOUND)
    expect(await hears()).toMatchObject(NOTHING)
    expect(emailsWith(thread.id)).toEqual([])
  })

  it('a title or another nickname tells nobody of it, and it can still be stopped', async () => {
    const { world, arjun, meera, childId } = family
    const thread = await asksForHer()
    await world.settle()
    const hears = await watches(arjun.call)
    must(await renames(meera.call, thread, 'The sea'))
    must(await updateChild(meera.call, childId, { name: 'Chinna', ageBand: '4-6' }))
    await world.settle()
    await world.tick()
    expect(await hears()).toMatchObject(NOTHING)
    must(await meera.call('deleteTurn', { turnId: thread.turns[0]?.id ?? '' }))
    await waitIsOver(world)
    expect(await hears()).toMatchObject(NOTHING)
    expect((await world.db.query('select 1 from thread')).rows).toEqual([])
    expect((await world.db.query('select 1 from safety_check where thread_id is not null')).rows).toEqual([])
    expect(world.problems).toEqual([])
  })

  it('goes with the account of whoever asked', async () => {
    const { world, arjun, meera } = family
    const thread = await asksForHer()
    await world.settle()
    const hears = await watches(arjun.call)
    must(await closeAccount(meera.call, { password: 'coffee-before-dawn' }))
    await waitIsOver(world)
    await hears()
    expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
    expect(emailsWith(thread.id)).toEqual([])
    expect((await world.db.query('select 1 from thread')).rows).toEqual([])
  })
})

describe('a yes', () => {
  it('given while it was shared counts for nothing after a stop', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, 'Hello', [circle])
    await world.settle()
    const { mark } = must(await seePostSharing(arjun.call, postId, circle))
    must(await unsharePost(arjun.call, postId, circle))
    expect(await sharePostWith(arjun.call, postId, circle, mark)).toEqual(LOOK_AGAIN)
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
  })

  it('counts for nothing once the words were changed and changed back', async () => {
    const { arjun, circle } = family
    const postId = await writes(arjun.call, 'Hello')
    const { mark } = must(await seePostSharing(arjun.call, postId, circle))
    must(await changePost(arjun.call, postId, { text: 'Something else' }))
    must(await changePost(arjun.call, postId, { text: 'Hello' }))
    expect(await sharePostWith(arjun.call, postId, circle, mark)).toEqual(LOOK_AGAIN)
  })

  it('to a memory counts for nothing once something was put in it', async () => {
    const { arjun, circle } = family
    const { id } = must(await createMemory(arjun.call, { title: 'Summer' }))
    const { mark } = must(await seeMemorySharing(arjun.call, id, circle))
    const things = [put('post', await writes(arjun.call, 'Hello'))]
    must(await changeMemory(arjun.call, id, { title: 'Summer', things }))
    expect(await shareMemoryWith(arjun.call, id, circle, mark)).toEqual(LOOK_AGAIN)
  })
})

describe('in two circles', () => {
  const twoCircles = async () => {
    const cousins = must(await startAlone(family.arjun.call, 'Cousins'))
    await joins(family.world, cousins, family.appa)
    await family.world.settle()
    return cousins
  }

  it('what is held in one waits in the other, since nobody has seen it', async () => {
    const { world, arjun, appa, circle } = family
    const cousins = await twoCircles()
    const postId = await writes(arjun.call, `My ${DOUBTFUL}`, [circle])
    await world.settle()
    must(await sharePost(arjun.call, postId, cousins))
    must(await changePost(arjun.call, postId, { text: 'My diary' }))
    await world.settle()
    // Open where it was put at once, and waiting where it was shared.
    expect((await seePost(appa.call, postId)).ok).toBe(true)
    expect(must(await seePostSharing(arjun.call, postId, cousins)).opensAt).not.toBeNull()
  })

  it('stopped where it would open first, it opens in the other on time, once', async () => {
    const { world, arjun, meera, appa, circle } = family
    const cousins = await twoCircles()
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    await minutesPass(world, WAIT - 1)
    must(await sharePost(arjun.call, postId, cousins))
    const [hers, his] = [await watches(meera.call), await watches(appa.call)]
    must(await unsharePost(arjun.call, postId, circle))
    await minutesPass(world, 2)
    await world.tick()
    expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
    must(await changePost(arjun.call, postId, { text: `My ${DOUBTFUL}` }))
    await world.settle()
    expect((must(await seePost(arjun.call, postId)) as Checked).check?.about).toBe('threats')
    must(await changePost(arjun.call, postId, { text: 'My diary' }))
    await waitIsOver(world)
    expect(await his()).toMatchObject({ hasNew: true, gone: [] })
    expect(await hers()).toMatchObject(NOTHING)
    await world.tick()
    expect(await his()).toMatchObject(NOTHING)
  })

  it('left by its author in one, it still opens in the other', async () => {
    const { world, arjun, meera, appa, circle } = family
    const cousins = await twoCircles()
    const { id } = must(await createMemory(arjun.call, { title: 'Summer' }))
    must(await shareMemory(arjun.call, id, circle))
    must(await shareMemory(arjun.call, id, cousins))
    must(await leaveCircle(arjun.call, circle))
    await waitIsOver(world)
    expect(await seeMemory(meera.call, id)).toEqual(NOT_FOUND)
    expect((await seeMemory(appa.call, id)).ok).toBe(true)
  })
})

it('a story that answers a child’s question goes out as ever, also when the child’s profile was changed', async () => {
  const { world, arjun, meera, appa, childId } = family
  const thread = await asksForHer()
  await waitIsOver(world)
  must(await updateChild(meera.call, childId, { name: 'Chinna', ageBand: '4-6' }))
  const id = await tells(arjun, meera, thread)
  await world.settle()
  expect(must(await seeThread(appa.call, thread)).turns.map((turn) => turn.id)).toContain(id)
})
