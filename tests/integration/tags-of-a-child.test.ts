import { expect, it, vi } from 'vitest'
import { leaveCircle, PASSWORD, relativeIn, setRole } from '../support/circles'
import { bothParents, keepChildOut, keepOutChildren, stepBack, twoCircles } from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { dispute, found, onlyCase, openAgain, postOf, shutDown, twoAdmins, WAR } from '../support/safety'
import { childs, seeMyTag, setMyTag, tagSeen } from '../support/tags'
import { removeChild } from '../support/children'
import { closeAccount } from '../support/closing'
import { writes } from '../support/timelines'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

/** Each way in which a child is no longer allowed where somebody's tag names them. */
const WAYS: Record<string, (on: TwoCircles) => Promise<unknown>> = {
  'the parent who made the profile says no': async ({ meera, child, circle }) =>
    must(await keepChildOut(meera.call, child.id, circle)),
  'the other parent says no': async ({ arjun, child, circle }) =>
    must(await keepChildOut(arjun.call, child.id, circle)),
  'both parents leave': async ({ arjun, meera, circle }) => {
    must(await leaveCircle(meera.call, circle))
    must(await leaveCircle(arjun.call, circle))
  },
  'both parents leave, the other one first': async ({ arjun, meera, circle }) => {
    must(await leaveCircle(arjun.call, circle))
    must(await leaveCircle(meera.call, circle))
  },
  'the circle is without children': async ({ appa, circle }) => must(await keepOutChildren(appa.call, circle)),
  'the circle is without children, and with them again': async ({ appa, circle }) => {
    must(await keepOutChildren(appa.call, circle))
    must(await keepOutChildren(appa.call, circle, false))
  },
  'the profile goes': async ({ arjun, meera, child }) => {
    must(await stepBack(arjun.call, child.id))
    must(await removeChild(meera.call, child.id))
  },
  'both parents close their accounts': async ({ arjun, meera, suresh, cousins }) => {
    // Nobody closes their account while a circle would be without anybody to run it.
    must(await setRole(meera.call, cousins, suresh.id, 'core'))
    must(await closeAccount(meera.call, { password: PASSWORD }))
    must(await closeAccount(arjun.call, { password: PASSWORD }))
  },
  'a parent says no while the circle is closed for now': async (on) => {
    const { first, second } = await twoAdmins(on.world)
    const war = await writes(on.arjun.call, WAR, [on.circle])
    await on.world.settle()
    must(await dispute(on.arjun.call, postOf(war)))
    const { id } = await onlyCase(first.call)
    must(await shutDown(first.call, id, 'circle', 'now'))
    must(await keepChildOut(on.arjun.call, on.child.id, on.circle))
    must(await openAgain(second.call, id, 'circle'))
  },
}

it.each(Object.keys(WAYS))('takes a child’s name out of the tags of others at once when %s', async (way) => {
  const on = await twoCircles()
  const { world, appa, meera, circle, child } = on
  must(await setRole(meera.call, circle, appa.id, 'core'))
  const priya = await relativeIn(world, circle, 'Priya')
  await bothParents(on, [circle])
  must(await setMyTag(appa.call, circle, childs(child.id, 'grandfather')))
  expect(await tagSeen(priya.call, circle, appa.id)).toBe('Bujji’s grandfather')
  await WAYS[way]?.(on)
  // Nothing in the background had time for it.
  expect(await tagSeen(priya.call, circle, appa.id)).toBe('grandfather')
  expect(must(await seeMyTag(appa.call, circle)).tag).toEqual(
    expect.not.objectContaining({ of: expect.anything() as unknown }),
  )
  for (const { call } of [priya, appa]) {
    const all = await found(call, circle)
    expect(all).not.toContain('Bujji')
    expect(all).not.toContain(child.id)
  }
})
