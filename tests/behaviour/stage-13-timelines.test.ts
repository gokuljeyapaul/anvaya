import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { newPerson, relativeIn, removeMember, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { appaAnswers, appaIn, arjunStartsACircle, ask, must, QUESTION, storyIn } from '../support/people'
import {
  everyPage,
  joins,
  seeCircleTimeline,
  seePost,
  sees,
  seesIn,
  seeTimeline,
  sharePost,
  wordsOf,
  writes,
} from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }

describe('13. Timelines', () => {
  let world: World
  let arjun: Someone['call']
  let family: Circle
  let cousins: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle: family } = await arjunStartsACircle(world))
    cousins = must(await startAlone(arjun, 'Cousins'))
    meera = await relativeIn(world, family, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('13.1 An entry has two dates: when it arrived, and when it happened if anyone knows. "1974" and "June 1974" are good enough.', async () => {
    const before = Date.now()
    const dates = [{ year: 1974 }, { year: 1974, month: 6 }, { year: 1974, month: 6, day: 2 }, null]
    for (const happened of dates) await writes(arjun, 'The house by the sea', [family], { happened })

    const { items } = must(await seeTimeline(meera.call))
    expect(items.map(({ happened }) => happened)).toEqual(dates.toReversed())
    for (const { arrivedAt } of items) {
      expect(Date.parse(arrivedAt)).toBeGreaterThanOrEqual(before - 1000)
      expect(Date.parse(arrivedAt)).toBeLessThanOrEqual(Date.now() + 1000)
    }
  })

  it('13.2 A personal timeline brings together everything its owner can see in all their circles, and their own private things.', async () => {
    await writes(meera.call, 'From Meera', [family])
    await writes(arjun, 'For the cousins', [cousins])
    await writes(arjun, 'Only for me')
    must(await ask(arjun, { circleId: family.id, tellerId: appaIn(family), question: QUESTION, withoutJoining: true }))
    expect(await sees(arjun)).toEqual(['question', 'Only for me', 'For the cousins', 'From Meera'])
    expect(await seesIn(arjun, family)).toEqual(['question', 'From Meera'])
    expect(await seesIn(arjun, cousins)).toEqual(['For the cousins'])
  })

  it('13.3 Something private is seen by nobody else until its owner shares it, and it can be shared with one circle and not another.', async () => {
    const kavya = await relativeIn(world, cousins, 'Kavya')
    const postId = await writes(arjun, 'A secret recipe')
    for (const { call } of [meera, kavya]) {
      expect(await sees(call)).toEqual([])
      expect(await seePost(call, postId)).toEqual(HIDDEN)
    }

    must(await sharePost(arjun, postId, family))
    expect(await sees(meera.call)).toEqual(['A secret recipe'])
    expect(must(await seePost(meera.call, postId)).text).toBe('A secret recipe')
    expect(await sees(kavya.call)).toEqual([])
    expect(await seePost(kavya.call, postId)).toEqual(HIDDEN)
  })

  it('13.4 Entries come in a steady order, a page at a time, with none missed or repeated when new ones arrive.', async () => {
    for (let i = 1; i <= 7; i += 1) await writes(arjun, `Day ${String(i)}`, [family])
    const all = await sees(meera.call)
    expect(all).toEqual([7, 6, 5, 4, 3, 2, 1].map((i) => `Day ${String(i)}`))

    const pages = await everyPage(
      (paging) => seeTimeline(meera.call, paging),
      { limit: 2 },
      () => writes(arjun, 'Something new', [family]),
    )
    expect(pages.flatMap(wordsOf)).toEqual(all)
  })

  it('13.5 Someone removed from a circle loses its entries at once, everywhere.', async () => {
    await joins(world, cousins, meera)
    const postId = await writes(arjun, 'For the family', [family])
    await writes(arjun, 'For the family too', [family])
    await writes(arjun, 'For the cousins', [cousins])
    const { next } = must(await seeTimeline(meera.call, { limit: 1 }))
    expect(next).not.toBeNull()

    must(await removeMember(arjun, family, meera.id))
    expect(await sees(meera.call)).toEqual(['For the cousins'])
    expect(await sees(meera.call, { before: next ?? '' })).toEqual([])
    expect(await seeCircleTimeline(meera.call, family)).toEqual(HIDDEN)
    expect(await seePost(meera.call, postId)).toEqual(HIDDEN)
  })

  it("13.6 Questions, stories and replies follow the rules they already have. A timeline never shows one to someone who couldn't open it before.", async () => {
    const asked = must(
      await ask(arjun, { circleId: family.id, tellerId: appaIn(family), question: QUESTION, withoutJoining: true }),
    )
    await appaAnswers(world, asked.linkUrl)
    const threadId = asked.thread.id
    must(await arjun('reply', { threadId, said: { kind: 'text', text: 'I remember!' } }))
    expect(await sees(arjun)).toEqual(['reply', 'story', 'question'])
    expect(await sees(meera.call)).toEqual([])
    expect(await seesIn(meera.call, family)).toEqual([])

    const story = await storyIn({ ...asked, arjun, circle: family })
    must(await arjun('confirmSpeaker', { turnId: story.id }))
    const { items } = must(await seeTimeline(meera.call))
    expect(items.map(({ kind }) => kind).toSorted()).toEqual(['question', 'story'])
    const heard = must(await meera.call('seeThread', { threadId })).turns.map(({ id }) => id)
    expect(items.map(({ turn }) => turn?.turnId).toSorted()).toEqual(heard.toSorted())
    expect(await sees((await newPerson(world, 'Suresh')).call)).toEqual([])
  })
})
