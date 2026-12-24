import { expect, it } from 'vitest'
import { appaAnswers, arjunAsksAppa } from '../support/people'
import { createWorld } from '../support/world'

it('a person can answer from a private link', async () => {
  const world = await createWorld()
  const { linkUrl } = await arjunAsksAppa(world)
  await appaAnswers(world, linkUrl)

  expect((await world.db.query(`select 1 from turn where kind = 'story'`)).rows).toHaveLength(1)
  expect(world.problems).toEqual([])
})
