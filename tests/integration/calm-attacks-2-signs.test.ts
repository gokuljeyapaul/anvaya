import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, hearsWhenAnyChildGoes, NOTHING, WAIT, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { allowChild } from '../support/parents'
import { removeChild } from '../support/children'
import { startAlone } from '../support/circles'
import { minutesPass } from '../support/letter-drafts'
import { sendLetter } from '../support/letters'
import { createMemory, put, seeMemory, shareMemory } from '../support/memories'
import { must } from '../support/people'
import { BAD, holdBack, NOT_FOUND, report } from '../support/safety'
import { joins, seePost, sharePost, unsharePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})

/** Meera's two circles. Arjun and Raman are only in the first. */
async function cousinsToo() {
  const { world, meera } = family
  const cousins = must(await startAlone(meera.call, 'Cousins'))
  await world.settle()
  return cousins
}
const secondsLeft = (postId: string, seconds: number) =>
  family.world.db.query(`update post_circle set shared_at = now() + $2::int * interval '1 second' where post_id = $1`, [
    postId,
    seconds,
  ])

describe('somebody who sees it in one circle', () => {
  it('hears nothing when a post for a child opens in another one', async () => {
    const { world, arjun, meera, circle, childId } = family
    const cousins = await cousinsToo()
    must(await allowChild(meera.call, childId, cousins))
    const postId = await writes(meera.call, 'Her song', [circle], { forChildId: childId })
    await waitIsOver(world)
    const hears = await watches(arjun.call)
    must(await sharePost(meera.call, postId, cousins))
    await world.settle()
    expect(await hears()).toMatchObject(NOTHING)
    await waitIsOver(world)
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('hears nothing when a memory with something for a child opens in another one', async () => {
    const { world, arjun, meera, circle, childId } = family
    const cousins = await cousinsToo()
    const postId = await writes(meera.call, 'Her song', [], { forChildId: childId })
    const { id } = must(
      await createMemory(meera.call, { title: 'Summer', things: [put('post', postId)], circleIds: [circle.id] }),
    )
    await waitIsOver(world)
    expect((await seeMemory(arjun.call, id)).ok).toBe(true)
    const hears = await watches(arjun.call)
    must(await shareMemory(meera.call, id, cousins))
    await waitIsOver(world)
    expect(await hears()).toMatchObject(NOTHING)
  })
})

describe('in the last seconds of the wait', () => {
  it('a stop is told to nobody', async () => {
    const { world, arjun, meera, circle } = family
    const hears = await watches(meera.call)
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    await secondsLeft(postId, 4)
    must(await unsharePost(arjun.call, postId, circle))
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('a check that ends then tells nobody before it can be seen', async () => {
    const { world, arjun, meera, circle } = family
    const hears = await watches(meera.call)
    const letGo = holdBack(family)
    const postId = await writes(arjun.call, 'My diary')
    must(await sharePost(arjun.call, postId, circle))
    await secondsLeft(postId, 4)
    letGo()
    await world.settle()
    const said = await hears()
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
    expect(said).toMatchObject(NOTHING)
  })
})

describe('what the check holds', () => {
  it('changes nothing in a memory when its wait is over', async () => {
    const { world, arjun, meera, circle } = family
    const postId = await writes(arjun.call, `Our ${BAD}`)
    const { id } = must(
      await createMemory(arjun.call, { title: 'Summer', things: [put('post', postId)], circleIds: [circle.id] }),
    )
    await world.settle()
    const before = must(await seeMemory(meera.call, id))
    expect(before).toMatchObject({ things: [], someForOthers: true })
    must(await sharePost(arjun.call, postId, circle))
    await world.settle()
    expect(must(await seeMemory(meera.call, id))).toEqual(before)
    await waitIsOver(world)
    expect(must(await seePost(arjun.call, postId))).toMatchObject({ check: { status: 'held' } })
    expect(must(await seeMemory(meera.call, id))).toEqual(before)
  })

  it('adds nothing to what is told when a child’s profile goes, when the only post for the child was held', async () => {
    const { world, arjun, meera, circle, childId } = family
    const postId = await writes(meera.call, `Her ${BAD}`, [circle], { forChildId: childId })
    await waitIsOver(world)
    expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
    const hears = await watches(arjun.call)
    const usual = await hearsWhenAnyChildGoes(family, hears)
    must(await removeChild(meera.call, childId))
    expect(await hears()).toMatchObject(usual)
  })

  it('nor when it was a letter', async () => {
    const { world, arjun, meera, circle, childId } = family
    const letter = { to: { personId: arjun.id }, text: `Her ${BAD}`, forChildId: childId } as const
    must(await sendLetter(meera.call, circle, letter))
    await waitIsOver(world)
    const hears = await watches(arjun.call)
    const usual = await hearsWhenAnyChildGoes(family, hears)
    must(await removeChild(meera.call, childId))
    expect(await hears()).toMatchObject(usual)
  })
})

it('a child’s profile that goes while a post still waits doesn’t tell of the post, and the wait goes on', async () => {
  const { world, arjun, meera, circle, childId } = family
  const hears = await watches(arjun.call)
  const usual = await hearsWhenAnyChildGoes(family, hears)
  const postId = await writes(meera.call, 'Her song', [circle], { forChildId: childId })
  await minutesPass(world, WAIT - 2)
  must(await removeChild(meera.call, childId))
  await world.tick()
  expect(await hears()).toMatchObject(usual)
  expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
  expect(await report(arjun.call, { kind: 'post', id: postId })).toEqual(NOT_FOUND)
  await waitIsOver(world)
  expect((await seePost(arjun.call, postId)).ok).toBe(true)
})

it('another circle that has opened tells those who are in it', async () => {
  const { world, arjun, meera, circle } = family
  const cousins = await cousinsToo()
  await joins(world, cousins, arjun)
  const hears = await watches(arjun.call)
  must(await sharePost(meera.call, await writes(meera.call, 'My diary'), circle))
  await waitIsOver(world)
  expect(await hears()).toMatchObject({ startAnew: false, gone: [], hasNew: true })
})
