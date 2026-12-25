import { expect, it, vi } from 'vitest'
import { relativeIn } from '../support/circles'
import { aFamily } from '../support/family'
import { everythingReadBy, idsIn } from '../support/reading-everything'
import { writes } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

/** SPEC 9.3 and 13.6. Two circles with the same two people in them, and one post in both. */
it('a cousin learns nothing of the other circle, whatever is asked', async () => {
  const world = await createWorld()
  const family = await aFamily(world)
  const { meera, circle, cousins } = family
  const priya = await relativeIn(world, cousins, 'Priya')
  const ids = await idsIn(world, family)
  await writes(meera.call, 'Between us in the first circle', [circle])

  const told = await everythingReadBy(world, priya.call, { ...ids, circleId: cousins.id })
  expect(told.join('\n')).toContain('The beach at last')
  const secrets = [circle.id, circle.name, 'Raman', 'Between us', 'secret beach', 'mangoes', 'Kuttima', ids.threadId]
  for (const secret of [...secrets, ids.readingId]) {
    expect(
      told.filter((answer) => answer.includes(secret)),
      secret,
    ).toEqual([])
  }
  expect(world.problems).toEqual([])
})
