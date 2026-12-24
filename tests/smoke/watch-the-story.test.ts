import { expect, it } from 'vitest'
import { appaTellsAStory, must, storyIn } from '../support/people'
import { createWorld } from '../support/world'

it('a gentle story can be approved as a show', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()
  const { id: turnId } = await storyIn(asked)

  must(await asked.arjun('directShow', { turnId, status: 'approved', keepScenes: [0, 1] }))
  expect(must(await asked.arjun('seeShow', { turnId })).status).toBe('approved')
  expect(world.problems).toEqual([])
})
