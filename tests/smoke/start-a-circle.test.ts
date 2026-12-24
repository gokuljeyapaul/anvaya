import { expect, it } from 'vitest'
import { arjunStartsACircle } from '../support/people'
import { createWorld } from '../support/world'

it('a person can sign up and start a circle', async () => {
  const world = await createWorld()
  const { circle } = await arjunStartsACircle(world)

  expect(circle.members).toHaveLength(2)
  expect(world.problems).toEqual([])
  await world.close()
})
