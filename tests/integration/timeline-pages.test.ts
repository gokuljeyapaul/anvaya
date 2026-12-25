import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { newPerson, relativeIn, removeMember, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { watchTerminal } from '../support/local'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import {
  deletePost,
  everyPage,
  inOneMillisecond,
  joins,
  seeCircleTimeline,
  sees,
  seeTimeline,
  wordsOf,
  writes,
} from '../support/timelines'
import type { Page, Paging } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const INVALID = { ok: false, error: 'invalid_request' }

describe('pages of a timeline', () => {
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
    await joins(world, cousins, meera)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const idsOf = (pages: Page[]) => pages.flatMap(({ items }) => items.map(({ id }) => id))
  const many = async (count: number, more: object = {}) => {
    for (let i = 1; i <= count; i += 1) await writes(arjun, `Day ${String(i)}`, [i % 2 ? family : cousins], more)
  }
  const nextOf = async (page: ReturnType<typeof seeTimeline>) => {
    const { next } = must(await page)
    expect(next, 'a next page').not.toBeNull()
    return next ?? ''
  }

  it('hold twenty unless asked otherwise, and end', async () => {
    await many(21)
    const first = must(await seeTimeline(arjun))
    expect(first.items).toHaveLength(20)
    const last = must(await seeTimeline(arjun, { before: first.next ?? '' }))
    expect(wordsOf(last)).toEqual(['Day 1'])
    expect(last.next).toBeNull()
    // Exactly full, and nothing after it: no button that leads to an empty page.
    expect(must(await seeTimeline(arjun, { limit: 21 })).next).toBeNull()
    expect(must(await seeTimeline(arjun, { limit: 1 })).items).toHaveLength(1)
    must(await seeTimeline(arjun, { limit: 50 }))
  })

  it.each([{ limit: 0 }, { limit: 51 }, { limit: -1 }, { limit: 2.5 }, { limit: 'all' }, { order: 'liked' }])(
    'cannot be asked for with %j',
    async (paging) => {
      expect(await seeTimeline(arjun, paging)).toEqual(INVALID)
      expect(await seeCircleTimeline(arjun, family, paging)).toEqual(INVALID)
    },
  )

  // Postgres tells microseconds apart and JavaScript doesn't, so a date that passes through JavaScript loses some.
  it.each([
    ['at the very same moment', 0],
    ['a microsecond apart', 1],
  ])('miss and repeat nothing when everything arrived %s', async (_when, apart) => {
    for (let i = 0; i < 3; i += 1) {
      const question = { circleId: family.id, tellerId: appaIn(family), question: QUESTION, withoutJoining: true }
      must(await ask(arjun, question))
    }
    await many(6)
    await inOneMillisecond(world.db, apart)
    const all = idsOf([must(await seeTimeline(arjun))])
    expect(new Set(all).size).toBe(9)
    for (const limit of [1, 2, 4]) {
      const pages = await everyPage((paging) => seeTimeline(arjun, paging), { limit })
      expect(idsOf(pages), `${String(limit)} at a time`).toEqual(all)
    }
  })

  it('miss and repeat nothing in one circle, whatever arrives meanwhile', async () => {
    await many(8)
    const see = (paging: Paging) => seeCircleTimeline(meera.call, family, paging)
    const all = idsOf([must(await see({}))])
    expect(all).toHaveLength(4)
    const arriving = () => many(3)
    expect(idsOf(await everyPage(see, { limit: 1 }, arriving))).toEqual(all)
  })

  it('miss and repeat nothing by when things happened, when many happened in one year', async () => {
    await many(4, { happened: { year: 1974 } })
    await many(3, { happened: { year: 1974, month: 6 } })
    await many(2, { happened: { year: 1974, month: 6, day: 2 } })
    const see = (paging: Paging) => seeTimeline(meera.call, { ...paging, order: 'happened' })
    const all = idsOf([must(await see({}))])
    expect(new Set(all).size).toBe(9)
    for (const limit of [1, 2, 4]) {
      const undated = () => many(1)
      expect(idsOf(await everyPage(see, { limit }, undated))).toEqual(all)
    }
  })

  it('go on from the same place after the last entry seen is gone', async () => {
    await many(5)
    const { items, next } = must(await seeTimeline(arjun, { limit: 2 }))
    must(await deletePost(arjun, items[1]?.post?.id ?? ''))
    expect(await sees(arjun, { before: next ?? '' })).toEqual(['Day 3', 'Day 2', 'Day 1'])
  })

  it('go on after a new release', async () => {
    await many(3)
    const before = await nextOf(seeTimeline(arjun, { limit: 1 }))
    world.restart()
    expect(await sees(arjun, { before })).toEqual(['Day 2', 'Day 1'])
  })

  it('are signed with a key of our own, made when first needed and shown to nobody', async () => {
    const printed = watchTerminal()
    await many(2)
    // Two pages at once, before there is a key: both must go on working.
    const both = await Promise.all([1, 2].map(() => nextOf(seeTimeline(arjun, { limit: 1 }))))
    for (const before of both) must(await seeTimeline(arjun, { before }))

    const { rows } = await world.db.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'public' and tablename ~ '(^|_)key$|secret'`,
    )
    expect(rows, 'a table for the key').toHaveLength(1)
    const kept = (await world.db.query(`select * from ${rows[0]?.name ?? ''}`)).rows
    expect(kept).toHaveLength(1)
    const secrets = Object.values(kept[0] as object).filter(
      (value) => String(value).length >= 32 && !(value instanceof Date),
    )
    expect(secrets.length).toBeGreaterThan(0)
    const shown = printed() + both.join(' ') + JSON.stringify(must(await seeTimeline(arjun, { limit: 1 })))
    for (const secret of secrets) expect(shown).not.toContain(String(secret))
  })

  it('lead nowhere else: not to another person, timeline or order', async () => {
    await many(6, { happened: { year: 1974 } })
    const mine = await nextOf(seeTimeline(arjun, { limit: 1 }))
    const inFamily = await nextOf(seeCircleTimeline(arjun, family, { limit: 1 }))
    const byDate = await nextOf(seeTimeline(arjun, { limit: 1, order: 'happened' }))
    const suresh = await newPerson(world, 'Suresh')

    const wrong = {
      'another person': seeTimeline(meera.call, { before: mine }),
      'a stranger': seeTimeline(suresh.call, { before: mine }),
      'another person in the circle': seeCircleTimeline(meera.call, family, { before: inFamily }),
      'another circle': seeCircleTimeline(arjun, cousins, { before: inFamily }),
      'from one circle to all': seeTimeline(arjun, { before: inFamily }),
      'from all to one circle': seeCircleTimeline(arjun, family, { before: mine }),
      'another order': seeTimeline(arjun, { before: mine, order: 'happened' }),
      'back to the first order': seeTimeline(arjun, { before: byDate }),
    }
    for (const [what, answer] of Object.entries(wrong)) expect(await answer, what).toEqual(INVALID)
    must(await seeTimeline(arjun, { before: mine }))
    must(await seeCircleTimeline(arjun, family, { before: inFamily }))
    must(await seeTimeline(arjun, { before: byDate, order: 'happened' }))
  })

  it('refuse a place that was changed or made up, and say nothing readable about it', async () => {
    await many(3)
    const next = await nextOf(seeTimeline(arjun, { limit: 1 }))
    const { id } = must(await atHome(arjun)).me
    for (const encoding of ['base64url', 'utf8', 'hex'] as const) {
      expect(Buffer.from(next, encoding).toString('latin1')).not.toContain(id)
    }
    // The very last letter may carry spare bits that mean nothing.
    const changed = Array.from({ length: next.length - 1 }, (_, i) => i)
      .filter((i) => i % 7 === 0 || i > next.length - 4)
      .map((i) => next.slice(0, i) + (next[i] === 'A' ? 'B' : 'A') + next.slice(i + 1))
    for (const before of [...changed, next.slice(0, -4), `${next}AAAA`, '', 'null', '0', id, "' or 1=1 --"]) {
      expect(await seeTimeline(arjun, { before }), before).toEqual(INVALID)
    }
  })

  it('end at once for someone who has lost the circle, and go on with the rest', async () => {
    await many(6)
    const everywhere = await nextOf(seeTimeline(meera.call, { limit: 1 }))
    const inFamily = await nextOf(seeCircleTimeline(meera.call, family, { limit: 1 }))
    must(await removeMember(arjun, family, meera.id))
    expect(await seeCircleTimeline(meera.call, family, { before: inFamily })).toEqual({ ok: false, error: 'not_found' })
    expect(await sees(meera.call, { before: everywhere })).toEqual(['Day 4', 'Day 2'])
  })
})
