import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { addMember, membersOf, relativeIn, removeMember, setRole } from '../support/circles'
import { arjunStartsACircle, ask, must, PAATI, QUESTION } from '../support/people'
import { BAD } from '../support/safety'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 11.13. */
const FULL = { ok: false, error: 'circle_full' }
let world: World
let arjun: Call
let circle: Circle
const open = async (circlePeopleMax = 15) => {
  world = await createWorld({ circlePeopleMax })
  ;({ arjun, circle } = await arjunStartsACircle(world))
}
beforeEach(() => open())
afterEach(() => {
  expect(world.problems).toEqual([])
})

it('they are in the circle just like the first', async () => {
  const added = must(await addMember(arjun, circle, PAATI))
  await world.settle()
  const appa = circle.members.find(({ joined }) => !joined)
  expect(added).toEqual({ ...appa, id: added.id, name: PAATI.name, callName: PAATI.callName })
  const meera = await relativeIn(world, circle, 'Meera')
  const seen = (await membersOf(meera.call, circle)).find(({ id }) => id === added.id)
  // What Arjun calls her is his alone.
  expect(seen).toEqual({ ...added, callName: null })
})

it('a full circle has no room for them, also when two are added at once', async () => {
  await open(3)
  const both = await Promise.all([addMember(arjun, circle, PAATI), addMember(arjun, circle, PAATI)])
  expect(both.filter(({ ok }) => ok)).toHaveLength(1)
  expect(both.filter(({ ok }) => !ok)).toEqual([FULL])
  expect(await addMember(arjun, circle, PAATI)).toEqual(FULL)
  const [added] = both.flatMap((one) => (one.ok ? [one.data] : []))
  must(await removeMember(arjun, circle, added?.id as never))
  must(await addMember(arjun, circle, PAATI))
})

it('nobody else reads a name that is held, and no private link shows what they are called', async () => {
  const meera = await relativeIn(world, circle, 'Meera')
  const { id, name } = must(await addMember(arjun, circle, { ...PAATI, name: `Kamala ${BAD}` }))
  const other = must(await addMember(arjun, circle, { ...PAATI, callName: `Paati ${BAD}` }))
  await world.settle()
  expect(name).toBe(`Kamala ${BAD}`)
  expect((await membersOf(meera.call, circle)).find((one) => one.id === id)?.name).toBe('?')
  const question = { circleId: circle.id, tellerId: other.id, question: QUESTION, withoutJoining: true }
  const { linkUrl } = must(await ask(arjun, question))
  await world.settle()
  expect(await world.browser(linkUrl)('seeQuestion', {})).toEqual({ ok: false, error: 'link_unusable' })
})

it('nobody can add them who doesn’t run this circle any more', async () => {
  const meera = await relativeIn(world, circle, 'Meera')
  must(await setRole(arjun, circle, meera.id, 'core'))
  must(await addMember(meera.call, circle, PAATI))
  must(await setRole(arjun, circle, meera.id, 'member'))
  expect(await addMember(meera.call, circle, PAATI)).toEqual({ ok: false, error: 'not_found' })
  expect(await membersOf(arjun, circle)).toHaveLength(4)
})
