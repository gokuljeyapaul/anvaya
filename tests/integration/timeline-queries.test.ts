import { expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { relativeIn, startAlone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { seeCircleTimeline, seeTimeline, writes } from '../support/timelines'
import { createWorld } from '../support/world'

/** Counted rather than timed: one more query for each entry is fast here, and slow with a real database far away. */
it.each([
  ['words only', 0],
  ['pictures', 2],
])(
  'a page of a timeline takes as many queries for a big family as for a small one: %s',
  async (_what, pictures) => {
    const world = await createWorld({ linksDailyMax: 100 })
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    const fill = async (home: Circle, posts: number) => {
      for (let i = 0; i < posts; i += 1) {
        const mediaIds: string[] = []
        while (mediaIds.length < pictures) {
          mediaIds.push(await sends(world, arjun, jpeg(), { contentType: 'image/jpeg' }))
        }
        await writes(arjun, `Day ${String(i)}`, [home], { mediaIds, happened: { year: 1974 } })
        const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
        must(await ask(arjun, question))
      }
      await writes(meera.call, 'From Meera', [circle])
    }
    const count = async () => {
      // Work in the background asks things as well.
      await world.settle()
      const counts: number[] = []
      for (const paging of [{ limit: 50 }, { limit: 50, order: 'happened' }]) {
        for (const see of [seeTimeline, (call: typeof arjun, page: object) => seeCircleTimeline(call, circle, page)]) {
          const before = world.queries.length
          must(await see(arjun, paging))
          counts.push(world.queries.length - before)
        }
      }
      return counts
    }

    await fill(circle, 1)
    // Anything done only once, ever, is done by now.
    await count()
    const small = await count()
    await fill(circle, 4)
    for (const name of ['Cousins', 'Neighbours', 'Old friends']) {
      const home = must(await startAlone(arjun, name))
      await relativeIn(world, home, `Friend${String(world.queries.length)}`)
      await fill(home, 3)
    }
    expect(must(await seeTimeline(arjun, { limit: 50 })).items.length).toBeGreaterThan(25)
    expect(await count()).toEqual(small)
  },
  30_000,
)
