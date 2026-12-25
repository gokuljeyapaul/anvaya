import { expect, it } from 'vitest'
import { appaJoins, appaTellsAStory, arjunInvitesPaati, must, PAATI_LOGIN, storyIn } from '../support/people'
import { createWorld } from '../support/world'
import { joins } from '../support/invitations'

it('someone new can join, and a teller can delete a story', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  const appa = await appaJoins(world, asked)
  const token = await arjunInvitesPaati(world, asked)
  must(await joins(world.browser(), token, { password: PAATI_LOGIN.password }))

  must(await appa('deleteTurn', { turnId: (await storyIn(asked)).id }))
  expect(world.problems).toEqual([])
})
