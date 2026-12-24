import { expect, it } from 'vitest'
import { appaTellsAStory, must, storyIn } from '../support/people'
import { createWorld } from '../support/world'

it('a person can confirm a story and keep a word from it', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()
  const { id: turnId } = await storyIn(asked)

  expect(must(await asked.arjun('confirmSpeaker', { turnId })).speakerConfirmed).toBe(true)
  expect(must(await asked.arjun('keepWord', { turnId, word: 1 })).text).toBe('பல்')
  expect(world.problems).toEqual([])
})
