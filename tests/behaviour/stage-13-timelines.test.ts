import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { newPerson, relativeIn, removeMember, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { appaAnswers, appaIn, arjunStartsACircle, ask, must, QUESTION, storyIn } from '../support/people'
import {
  changePost,
  createPost,
  everyPage,
  joins,
  seeCircleTimeline,
  seePost,
  seePosts,
  sees,
  seesIn,
  seeTimeline,
  sharePost,
  unsharePost,
  wordsOf,
  writes,
} from '../support/timelines'
import { allowAi, catchUp, draftWorld, showsPage, startDraft, WRITTEN } from '../support/letter-drafts'
import { twoWriters } from '../support/letters'
import { createMemory, seeMemories } from '../support/memories'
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

  it("13.6 Questions, stories and replies follow the rules they already have, and stand on a timeline together as one entry (26.8). A timeline never shows one to someone who couldn't open it before.", async () => {
    const asked = must(
      await ask(arjun, { circleId: family.id, tellerId: appaIn(family), question: QUESTION, withoutJoining: true }),
    )
    await appaAnswers(world, asked.linkUrl)
    const threadId = asked.thread.id
    must(await arjun('reply', { threadId, said: { kind: 'text', text: 'I remember!' } }))
    expect(await sees(arjun)).toEqual(['question'])
    expect(must(await seeTimeline(arjun)).items[0]?.gathering?.latest).toMatchObject({ kind: 'reply' })
    expect(await sees(meera.call)).toEqual([])
    expect(await seesIn(meera.call, family)).toEqual([])

    const story = await storyIn({ ...asked, arjun, circle: family })
    must(await arjun('confirmSpeaker', { turnId: story.id }))
    const { items } = must(await seeTimeline(meera.call))
    expect(items.map(({ kind }) => kind)).toEqual(['question'])
    const heard = must(await meera.call('seeThread', { threadId })).turns.map(({ id }) => id)
    expect([items[0]?.turn?.turnId, items[0]?.gathering?.latest.turnId]).toEqual(heard)
    expect(await sees((await newPerson(world, 'Suresh')).call)).toEqual([])
  })
  it('13.7 Whoever wrote a post can correct its words and when it happened, and others see that it was changed.', async () => {
    const postId = await writes(arjun, 'The house by the see', [family], { happened: { year: 1974 } })
    await writes(arjun, 'Written later', [family])
    const before = must(await seeTimeline(meera.call)).items
    expect(before.map(({ post }) => post?.changed)).toEqual([false, false])
    expect(await changePost(meera.call, postId, { text: 'Mine now' })).toEqual(HIDDEN)

    must(await changePost(arjun, postId, { text: 'The house by the sea' }))
    const happened = { year: 1975, month: 6 }
    const own = must(await changePost(arjun, postId, { happened }))
    expect(own).toMatchObject({ id: postId, text: 'The house by the sea', happened, changed: true })

    expect(must(await seePost(meera.call, postId))).toEqual({ ...own, circles: null, createdAt: null })
    const { items } = must(await seeTimeline(meera.call))
    // It says that it was changed, never when, and it hasn't moved.
    expect(items.map(({ id, arrivedAt }) => [id, arrivedAt])).toEqual(before.map((one) => [one.id, one.arrivedAt]))
    expect(items[1]).toMatchObject({ happened, post: { text: 'The house by the sea', changed: true } })
    expect(items[0]).toEqual(before[0])
  })

  it('13.8 Somebody can list only what they have kept private.', async () => {
    const secret = await writes(arjun, 'Only for me')
    const shared = await writes(arjun, 'For the family', [family])
    await writes(meera.call, 'Only for Meera')
    const hidden = must(await createMemory(arjun, { title: 'My recipes' })).id
    const told = must(await createMemory(arjun, { title: 'The beach', circleIds: [family.id] })).id

    const posts = async (which?: object) => must(await seePosts(arjun, which)).items.map(({ id }) => id)
    const memories = async (which?: object) => must(await seeMemories(arjun, which)).items.map(({ id }) => id)
    expect([await posts(), await memories()]).toEqual([
      [shared, secret],
      [told, hidden],
    ])
    expect([await posts({ private: true }), await memories({ private: true })]).toEqual([[secret], [hidden]])

    must(await sharePost(arjun, secret, cousins))
    must(await unsharePost(arjun, shared, family))
    expect(await posts({ private: true })).toEqual([shared])
  })

  it('13.9 A post can start as something spoken or handwritten, by the same rules as a letter.', async () => {
    const drafts = await draftWorld()
    const { arjun: writer, meera: reader, circle } = await twoWriters(drafts)
    await allowAi(writer.call)
    const page = await showsPage(drafts, writer.call)
    const { id: draftId } = must(await startDraft(writer.call, [page]))
    await catchUp(drafts)
    const post = { text: WRITTEN, circleIds: [circle.id], draftId }
    const { id } = must(await createPost(writer.call, post))
    // The picture always stays beside it.
    expect(must(await seePost(reader.call, id))).toMatchObject({ textFrom: 'pages', media: [{ id: page }] })
    expect(await createPost(writer.call, post)).toEqual({ ok: false, error: 'invalid_request' })
  })

  it('13.11 Somebody can look at certain days only, by when things arrived or by when they happened. What happened in "June 1974" or "1974" is found on any day of it.', async () => {
    const [day, month, year] = [{ year: 1974, month: 6, day: 2 }, { year: 1974, month: 6 }, { year: 1974 }]
    for (const happened of [day, month, year]) await writes(arjun, 'The house', [family], { happened })
    await writes(arjun, 'The wedding', [family], { happened: { year: 1975, month: 1 } })
    const lastSpring = await writes(arjun, 'Nobody knows when', [family])
    await world.db.query(`update post_circle set shared_at = '2026-03-10T12:00:00Z' where post_id = $1`, [lastSpring])

    const datesIn = async (from: string, to: string) => {
      const days = { from, to, order: 'happened' }
      const pages = [await seeTimeline(meera.call, days), await seeCircleTimeline(meera.call, family, days)]
      const [own, circles] = pages.map((page) => must(page).items.map(({ happened }) => happened))
      expect(circles).toEqual(own)
      return own
    }
    expect(await datesIn('1974-06-02', '1974-06-02')).toEqual([day, month, year])
    expect(await datesIn('1974-06-03', '1974-07-31')).toEqual([month, year])
    expect(await datesIn('1974-07-01', '1974-12-31')).toEqual([year])
    expect(await sees(meera.call, { from: '1975-01-01', order: 'happened' })).toEqual(['The wedding'])
    expect(await sees(meera.call, { from: '2026-03-10', to: '2026-03-10' })).toEqual(['Nobody knows when'])
    expect(await sees(meera.call, { from: '2026-03-11' })).toEqual([
      'The wedding',
      'The house',
      'The house',
      'The house',
    ])
  })
})
