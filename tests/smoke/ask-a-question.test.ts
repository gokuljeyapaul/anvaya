import { expect, it } from 'vitest'
import { arjunAsksAppa, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'

it('a person can ask a question and its private link opens it', async () => {
  const world = await createWorld()
  const { linkUrl } = await arjunAsksAppa(world)

  expect(must(await world.browser(linkUrl)('seeQuestion', {})).question).toBe(QUESTION.text)
  expect(world.problems).toEqual([])
  await world.close()
})
