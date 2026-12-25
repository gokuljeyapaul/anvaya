import { expect, it } from 'vitest'
import { household, readyToSend, talksToHelper } from '../support/helper'
import { has, letterWorld } from '../support/letters'

it('Paati tells the helper to send a message, says yes, and Arjun has it', async () => {
  const world = await letterWorld()
  const { arjun, paati } = await household(world)
  const talk = await talksToHelper(world, paati.call)
  await readyToSend(world, talk)
  await talk.says('Yes')
  expect((await has(arjun.call)).letters).toHaveLength(1)
  expect(world.problems).toEqual([])
}, 30_000)
