import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { leaveCircle, newPerson, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { arjunStartsACircle, must } from '../support/people'
import {
  createPost,
  deletePost,
  seePost,
  sees,
  seesIn,
  seeTimeline,
  sharePost,
  unsharePost,
  writes,
} from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const DAY_MS = 24 * 60 * 60 * 1000

describe('posts', () => {
  let world: World
  let arjun: Someone['call']
  let family: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle: family } = await arjunStartsACircle(world))
    meera = await relativeIn(world, family, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('come back as they were written, and only their author is told where they are shared', async () => {
    const post = must(
      await createPost(meera.call, { text: ' Rain at last \n', happened: { year: 2020 }, circleIds: [family.id] }),
    )
    expect(post).toMatchObject({
      author: { personId: meera.id, name: 'Meera' },
      text: 'Rain at last',
      media: [],
      happened: { year: 2020 },
      circles: [family.id],
    })
    expect(must(await seePost(meera.call, post.id))).toEqual(post)

    expect(must(await seePost(arjun, post.id))).toEqual({ ...post, circles: null })
    const [entry] = must(await seeTimeline(arjun)).items
    expect(entry?.post).toEqual({ ...post, circles: null })
  })

  const REFUSED: [string, { text?: string; circleIds?: string[]; mediaIds?: string[] }][] = [
    ['nothing at all', {}],
    ['only spaces', { text: ' \n ' }],
    ['a circle that is not theirs', { text: 'Hello', circleIds: ['family', 'other'] }],
    ['a circle that does not exist', { text: 'Hello', circleIds: [crypto.randomUUID()] }],
    ['media that does not exist', { text: 'Hello', mediaIds: [crypto.randomUUID()] }],
  ]
  it.each(REFUSED)('are refused, and nothing is made, with %s', async (_what, { circleIds = [], ...post }) => {
    const other = must(await startAlone((await newPerson(world, 'Suresh')).call, 'Neighbours'))
    const known = new Map([
      ['family', family.id],
      ['other', other.id],
    ])
    expect(await createPost(arjun, { ...post, circleIds: circleIds.map((id) => known.get(id) ?? id) })).toEqual(INVALID)
    expect(await sees(arjun)).toEqual([])
    expect(await sees(meera.call)).toEqual([])
  })

  it.each([
    { year: 1974, month: 13 },
    { year: 1974, month: 0 },
    { year: 1974, month: 2, day: 30 },
    { year: 1973, month: 2, day: 29 },
    { year: 1974, month: 6, day: 31 },
    { year: 1974, month: 6, day: 0 },
    { year: 1974, day: 2 },
    { year: 1974.5 },
    { year: -1 },
    { month: 6 },
    { year: '1974' },
    'June 1974',
  ])('never have a date that is not one: %j', async (happened) => {
    expect(await createPost(arjun, { text: 'Hello', happened })).toEqual(INVALID)
  })

  it('never have a date still to come', async () => {
    const datesAfter = (ms: number) => {
      const then = new Date(Date.now() + ms)
      return { year: then.getUTCFullYear(), month: then.getUTCMonth() + 1, day: then.getUTCDate() }
    }
    // Tomorrow has already begun for someone further east, so one day ahead is fine.
    const { year, month, day } = datesAfter(2 * DAY_MS)
    const nextMonth = datesAfter(32 * DAY_MS)
    for (const happened of [
      { year, month, day },
      { year: nextMonth.year, month: nextMonth.month },
      { year: datesAfter(0).year + 2 },
    ]) {
      expect(await createPost(arjun, { text: 'Hello', happened }), JSON.stringify(happened)).toEqual(INVALID)
    }
    for (const happened of [
      datesAfter(0),
      datesAfter(DAY_MS),
      { year: datesAfter(0).year },
      { year: 1972, month: 2, day: 29 },
    ]) {
      expect(must(await createPost(arjun, { text: 'Hello', happened })).happened).toEqual(happened)
    }
  })

  it('hold up to 5000 characters', async () => {
    const longest = 'அ'.repeat(5000)
    expect(must(await createPost(arjun, { text: ` ${longest} ` })).text).toBe(longest)
    expect(await createPost(arjun, { text: `${longest}அ` })).toEqual(INVALID)
  })

  it('can be shared and taken back, as often as someone presses', async () => {
    const postId = await writes(arjun, 'A long walk')
    for (let i = 0; i < 2; i += 1) must(await sharePost(arjun, postId, family))
    expect(must(await seePost(arjun, postId)).circles).toEqual([family.id])
    expect(await seesIn(meera.call, family)).toEqual(['A long walk'])

    for (let i = 0; i < 2; i += 1) must(await unsharePost(arjun, postId, family))
    expect(must(await seePost(arjun, postId)).circles).toEqual([])
    expect(await seePost(meera.call, postId)).toEqual(HIDDEN)
    expect(await sees(meera.call)).toEqual([])
    expect(await seesIn(arjun, family)).toEqual([])
    expect(await sees(arjun)).toEqual(['A long walk'])
  })

  it('belong to their author: even whoever runs the circle can only look', async () => {
    const postId = await writes(meera.call, 'My own words', [family])
    const cousins = must(await startAlone(arjun, 'Cousins'))
    expect(await sharePost(arjun, postId, cousins)).toEqual(HIDDEN)
    expect(await unsharePost(arjun, postId, family)).toEqual(HIDDEN)
    expect(await deletePost(arjun, postId)).toEqual(HIDDEN)
    expect(await seesIn(arjun, family)).toEqual(['My own words'])

    const nobody = world.browser()
    for (const act of [seePost, deletePost]) {
      expect(await act(nobody, postId)).toEqual({ ok: false, error: 'sign_in_required' })
      expect(await act(arjun, crypto.randomUUID())).toEqual(HIDDEN)
    }
  })

  it('are only shared with a circle their author is in', async () => {
    const postId = await writes(meera.call, 'My own words')
    const cousins = must(await startAlone(arjun, 'Cousins'))
    for (const circle of [cousins, { id: crypto.randomUUID() as Circle['id'] }]) {
      expect(await sharePost(meera.call, postId, circle)).toEqual(INVALID)
    }
    must(await leaveCircle(meera.call, family))
    expect(await sharePost(meera.call, postId, family)).toEqual(INVALID)
    expect(await createPost(meera.call, { text: 'Still here?', circleIds: [family.id] })).toEqual(INVALID)
    expect(must(await seePost(meera.call, postId)).circles).toEqual([])
    expect(await sees(arjun)).toEqual([])
  })

  it.each(['deletes it', 'takes it back'])('stay when their author leaves, until the author %s', async (what) => {
    const postId = await writes(meera.call, 'My own words', [family])
    must(await removeMember(arjun, family, meera.id))
    expect(await seesIn(arjun, family)).toEqual(['My own words'])
    expect(await sees(meera.call)).toEqual(['My own words'])

    must(await (what === 'deletes it' ? deletePost(meera.call, postId) : unsharePost(meera.call, postId, family)))
    expect(await seesIn(arjun, family)).toEqual([])
    expect(await seePost(arjun, postId)).toEqual(HIDDEN)
    expect(await sees(meera.call)).toEqual(what === 'deletes it' ? [] : ['My own words'])
  })

  it('are gone from every timeline once deleted', async () => {
    const cousins = must(await startAlone(arjun, 'Cousins'))
    must(await setRole(arjun, family, meera.id, 'core'))
    const postId = await writes(arjun, 'Said too soon', [family, cousins])
    must(await deletePost(arjun, postId))
    for (const call of [arjun, meera.call]) {
      expect(await sees(call)).toEqual([])
      expect(await seePost(call, postId)).toEqual(HIDDEN)
    }
    expect(await deletePost(arjun, postId)).toEqual(HIDDEN)
  })
})
