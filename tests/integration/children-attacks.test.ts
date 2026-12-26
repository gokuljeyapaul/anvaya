import { describe, expect, it, vi } from 'vitest'
import { createChild, removeChild } from '../support/children'
import { seeThread } from '../support/conversations'
import { asks, gatheredFamily, handOver } from '../support/gatherings'
import { allowChild, askParent, becomeParent, keepChildOut, stepBack, twoCircles } from '../support/parents'
import { must } from '../support/people'
import {
  decide,
  dispute,
  NOT_FOUND,
  onlyCase,
  openAgain,
  postOf,
  shutDown,
  startAdmin,
  twoAdmins,
  WAR,
} from '../support/safety'
import { changePost, seePost, writes } from '../support/timelines'

/** Attacks on SPEC 30: what is left when a child is kept out, or when one of the parents goes. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

describe('no parent decides as an admin about what was made for their child, whenever they said yes', () => {
  it.each(['steps back', 'says that it is for nobody'])('also once whoever made it %s', async (how) => {
    const family = await twoCircles()
    const { world, meera, arjun, circle, child } = family
    const { first } = await twoAdmins(world)
    must(await allowChild(meera.call, child.id, circle))
    const postId = await writes(meera.call, WAR, [circle], { forChildId: child.id })
    await world.settle()
    must(await dispute(meera.call, postOf(postId)))
    must(await askParent(meera.call, child.id, arjun))
    must(await becomeParent(arjun.call, child.id, [circle]))
    world.change({ admins: [first.id, arjun.id] })
    must(await startAdmin(arjun.call))
    expect(await onlyCase(arjun.call)).toMatchObject({ mayDecide: false })
    must(
      await (how === 'steps back'
        ? stepBack(meera.call, child.id)
        : changePost(meera.call, postId, { forChildId: null })),
    )
    const { id, mayDecide } = await onlyCase(arjun.call)
    expect(mayDecide).toBe(false)
    expect(await decide(arjun.call, id, 'open')).toEqual({ ok: false, error: 'not_yours_to_decide' })
  })
})

describe('a question for a child that was handed over, and kept back when the child was kept out', () => {
  it.each(['the child is allowed again', 'the profile has gone'])(
    'reaches them when it is handed over again once %s',
    async (what) => {
      const { world, arjun, meera, appa, circle } = await gatheredFamily()
      const child = must(await createChild(arjun.call, circle))
      const first = must(await asks(arjun.call, circle, appa, 'Who sang?', { forChildId: child.id })).thread.id
      const toMeera = async () => {
        const asked = await handOver(arjun.call, first, meera)
        // To hear that it was kept back is fine as well: then Arjun asks anew.
        if (!asked.ok) return asked.error === 'kept_back'
        const { thread } = asked.data
        await world.settle()
        return (await seeThread(meera.call, thread)).ok
      }
      expect(await toMeera()).toBe(true)
      must(await keepChildOut(arjun.call, child.id, circle))
      must(
        await (what === 'the profile has gone'
          ? removeChild(arjun.call, child.id)
          : allowChild(arjun.call, child.id, circle)),
      )
      // If Arjun hears that it was handed over, she has to have something to answer.
      expect(await toMeera()).toBe(true)
    },
  )
})

it('saying yes to being a parent takes nothing from a circle that is closed for now, which they weren’t told of', async () => {
  const { world, meera, arjun, suresh, circle, cousins, child } = await twoCircles()
  const { first, second } = await twoAdmins(world)
  for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
  const postId = await writes(meera.call, 'Her first step', [circle, cousins], { forChildId: child.id })
  const war = await writes(arjun.call, WAR, [cousins])
  await world.settle()
  must(await dispute(arjun.call, postOf(war)))
  const { id } = await onlyCase(first.call)
  must(await askParent(meera.call, child.id, arjun))
  must(await shutDown(first.call, id, 'circle', 'now'))
  must(await becomeParent(arjun.call, child.id, [circle]))
  must(await openAgain(second.call, id, 'circle'))
  // Without a yes from Arjun the child isn't there yet. Nobody said no either, so with it all is there again.
  expect(await seePost(suresh.call, postId)).toEqual(NOT_FOUND)
  must(await allowChild(arjun.call, child.id, cousins))
  expect((await seePost(suresh.call, postId)).ok).toBe(true)
})
