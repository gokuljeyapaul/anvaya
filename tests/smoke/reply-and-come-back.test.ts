import { expect, it } from 'vitest'
import { appaJoins, appaTellsAStory, must } from '../support/people'
import { createWorld } from '../support/world'
import { atHome } from '../support/home'

it('a teller can join, hear a reply and find it on Home', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  must(await asked.arjun('reply', { threadId: asked.thread.id, said: { kind: 'text', text: 'Really?' } }))
  const appa = await appaJoins(world, asked)

  expect(must(await atHome(appa)).news.map((item) => item.kind)).toContain('reply')
  expect(world.problems).toEqual([])
})
