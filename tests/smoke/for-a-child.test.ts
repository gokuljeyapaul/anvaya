import { expect, it } from 'vitest'
import { handedOver, leaveView, seeStory, seeView } from '../support/children'
import { PASSWORD } from '../support/circles'
import { must } from '../support/people'
import { createWorld } from '../support/world'

it('Meera picks a story, hands over her phone, and gets it back', async () => {
  const world = await createWorld()
  const { phone, storyId } = await handedOver(world)
  expect(must(await seeView(phone)).stories).toHaveLength(1)
  must(await seeStory(phone, storyId))
  must(await leaveView(phone, { password: PASSWORD }))
  must(await phone('home', {}))
  expect(world.problems).toEqual([])
}, 30_000)
