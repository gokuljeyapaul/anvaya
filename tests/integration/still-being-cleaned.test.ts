import { expect, it } from 'vitest'
import { appaAnswers, arjunAsksAppa, storyIn } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Just before the first look at something, another request takes its file to clean it, and is slow. */
function anotherCleansFirst(world: World): () => void {
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => (letGo = resolve))
  const taken = new Promise<void>((resolve) => {
    world.files.beforeWriting = () => {
      resolve()
      return held
    }
  })
  world.beforeQuery = (sql) => {
    if (!sql.includes('"isEndless"')) return undefined
    world.beforeQuery = () => undefined
    void world.tickAlone()
    return taken
  }
  return letGo
}

async function appaAnswersMeanwhile() {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await world.settle()
  world.change({ safetyWaitMs: 20 })
  const letGo = anotherCleansFirst(world)
  await appaAnswers(world, asked.linkUrl)
  // Long enough for the look to find out that the recording isn't clean yet.
  await new Promise((resolve) => setTimeout(resolve, 300))
  await expect(storyIn(asked)).rejects.toThrow()
  return { world, asked, letGo }
}

it('what Appa told is there as soon as his recording is clean, whoever cleans it, and not a minute later', async () => {
  const { world, asked, letGo } = await appaAnswersMeanwhile()
  letGo()
  await world.settle()
  expect((await storyIn(asked)).kind).toBe('story')
  expect(world.problems).toEqual([])
})
