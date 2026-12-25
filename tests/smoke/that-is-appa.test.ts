import { expect, it } from 'vitest'
import { beforeAppaJoins, joinsAsAppa, saysIsThem } from '../support/confirming'
import { letterWorld, seeLetter } from '../support/letters'
import { must } from '../support/people'

it('what Meera wrote to Appa opens when she says that it is him', async () => {
  const world = await letterWorld()
  const family = await beforeAppaJoins(world)
  const appa = await joinsAsAppa(world, family)
  expect((await seeLetter(appa.call, family.letterId)).ok).toBe(false)
  must(await saysIsThem(family.meera.call, family.circle, appa.id, true))
  must(await seeLetter(appa.call, family.letterId))
  expect(world.problems).toEqual([])
}, 30_000)
