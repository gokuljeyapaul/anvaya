import { expect, it } from 'vitest'
import { coreOf, leaveCircle, relativeIn, setRole, startAlone, updateProfile } from '../support/circles'
import { arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import { atHome } from '../support/home'

it('a person can fill in a profile, share a circle and leave it for another', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  const city = { name: 'Berlin', country: 'DE' }
  must(await updateProfile(arjun, { name: 'Arjun', language: 'en-IN', city, timeZone: 'Europe/Berlin' }))

  must(await setRole(arjun, circle, meera.id, 'core'))
  must(await leaveCircle(arjun, circle))
  must(await startAlone(arjun, 'Berlin friends'))

  expect(await coreOf(meera.call, circle)).toEqual(['Meera'])
  expect(must(await atHome(arjun)).circles.map(({ name }) => name)).toEqual(['Berlin friends'])
  expect(world.problems).toEqual([])
})
