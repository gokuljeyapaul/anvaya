import { expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { membersOf, relativeIn, seeProfile, setMemberCity, setRole, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { seeMedia, sends } from '../support/media'
import { appaIn, appaJoins, arjunAsksAppa, arjunStartsACircle, must } from '../support/people'
import { BAD, block, found, NOT_FOUND, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { createWorld } from '../support/world'

const HOME = { language: 'en-IN', city: null, timeZone: null } as const
const nameOf = async (call: Call, circle: SafeFamily['circle'], id: string) =>
  (await membersOf(call, circle)).find((one) => one.id === id)?.name

async function withPicture({ world, arjun }: SafeFamily): Promise<string> {
  const pictureId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { ...HOME, name: 'Arjun', pictureId }))
  await world.settle()
  return pictureId
}

it('the city somebody types is checked before others read it, for themselves and for somebody without a login', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  const city = { name: `Go away ${BAD}`, country: 'IN' }
  must(await updateProfile(arjun, { ...HOME, name: 'Arjun', city }))
  must(await setMemberCity(arjun, circle, appaIn(circle), { city }))
  await world.settle()
  expect(await found(meera.call, circle)).not.toContain('Go away')
})

it('a name can still be closed by reports while its owner has another one waiting or held', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  must(await updateProfile(arjun.call, { ...HOME, name: `Something else ${BAD}` }))
  await world.settle()
  expect(await nameOf(appa.call, circle, arjun.id)).toBe('Arjun')
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }))
  expect(await nameOf(appa.call, circle, arjun.id)).toBe('?')
})

it('so can the name of a circle', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  must(await arjun.call('changeCircle', { circleId: circle.id, name: `Something else ${BAD}` }))
  await world.settle()
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'circle', id: circle.id }))
  expect(must(await appa.call('seeCircle', { circleId: circle.id })).name).toBe('?')
})

it('reports about the name that others read say nothing about the next one', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  world.safety.broken.add('look')
  must(await updateProfile(arjun.call, { ...HOME, name: 'Arjun Raman' }))
  await world.settle()
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }))
  world.safety.broken.clear()
  await world.db.query('update safety_check set next_try_at = now() where next_try_at > now()')
  await world.tick()
  expect(await nameOf(appa.call, circle, arjun.id)).toBe('Arjun Raman')
})

it.each<[string, (by: Someone, of: Someone) => Promise<unknown>]>([
  ['reported', async (by, of) => must(await report(by.call, { kind: 'person', id: of.id }))],
  ['blocked', async (by, of) => must(await block(by.call, of))],
])('whoever %s somebody no longer sees their picture', async (_, act) => {
  const family = await safeFamily()
  const { arjun, meera, appa, circle } = family
  const pictureId = await withPicture(family)
  await act(meera, arjun)
  expect(await seeMedia(meera.call, pictureId)).toEqual(NOT_FOUND)
  expect((await membersOf(meera.call, circle)).find(({ id }) => id === arjun.id)?.pictureId).toBeNull()
  must(await seeMedia(appa.call, pictureId))
})

it('a core member can report somebody whom they once named, now that it is that person’s own profile', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await appaJoins(world, asked)
  must(await report(asked.arjun, { kind: 'person', id: asked.thread.teller.personId }))
})

it('somebody who was named by another hears that their own name was closed', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  const appa = await appaJoins(world, asked)
  const [meera, radha] = [
    await relativeIn(world, asked.circle, 'Meera'),
    await relativeIn(world, asked.circle, 'Radha'),
  ]
  for (const { call } of [meera, radha]) must(await report(call, { kind: 'person', id: asked.thread.teller.personId }))
  expect(await nameOf(meera.call, asked.circle, asked.thread.teller.personId)).toBe('?')
  expect(must(await seeProfile(appa))).toMatchObject({ check: { status: 'held' } })
})

it('nobody can keep another’s invitation closed with a name that nobody reads', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  must(await setRole(arjun, circle, meera.id, 'core'))
  const personId = appaIn(circle)
  must(await meera.call('changeMember', { circleId: circle.id, personId, name: `No ${BAD}` }))
  await world.settle()
  const who = { kind: 'already_here', personId } as const
  must(await arjun('invite', { circleId: circle.id, email: 'appa@example.com', who }))
  await world.settle()
  expect(world.email.sent).toHaveLength(1)
})
