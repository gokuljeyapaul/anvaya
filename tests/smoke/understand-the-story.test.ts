import { expect, it } from 'vitest'
import { appaTellsAStory, storyIn } from '../support/people'
import { createWorld } from '../support/world'

it('a story is understood, and still plays', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()

  const story = await storyIn(asked)
  expect(story).toMatchObject({ hasAudio: true, understanding: { status: 'ready' } })
  expect(world.problems).toEqual([])
})
