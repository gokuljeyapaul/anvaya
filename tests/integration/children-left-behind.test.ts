import { describe, expect, it, vi } from 'vitest'
import { createChild, removeChild } from '../support/children'
import { seeThread } from '../support/conversations'
import { asks, gatheredFamily, handOver } from '../support/gatherings'
import { allowChild, askParent, becomeParent, keepChildOut, stepBack, twoCircles } from '../support/parents'
import { must } from '../support/people'
import { decide, dispute, onlyCase, postOf, startAdmin, twoAdmins, WAR } from '../support/safety'
import { changePost, writes } from '../support/timelines'

/** SPEC 30: what is left when a child is kept out, or when one of the parents goes. */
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
        const { thread } = must(await handOver(arjun.call, first, meera))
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
      // Arjun hears that it was handed over, so she has to have something to answer.
      expect(await toMeera()).toBe(true)
      // The old one stays shut: a new yes brings nothing back.
      const { rows } = await world.db.query<{ kept: boolean }>(
        `select is_kept_back as kept from turn join thread on thread.id = thread_id
          where teller_id = $1 and kind = 'question' order by thread.instead_number`,
        [meera.id],
      )
      expect(rows.map(({ kept }) => kept)).toEqual([true, false])
    },
  )
})
