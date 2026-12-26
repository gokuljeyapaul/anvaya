import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { invitationFor, invite, newPerson } from '../support/circles'
import { aFamily, whatTheySee } from '../support/family'
import { clearsAll, clearedIn, countOf, daysPass, everything, forgetTries, tablesInUse } from '../support/housekeeping'
import type { Keep, Kind } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { sends, startMedia, uploads } from '../support/media'
import { appaAnswers, appaTellsAStory, arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { declines, joins, seesInvitation } from '../support/invitations'

const JPEG = { contentType: 'image/jpeg' }
const LINK_DAYS = 7

describe('things that are kept for a while', () => {
  let world: World
  let nila: Call

  const begin = async (keep: Partial<Keep> = {}) => {
    world = await createWorld({ keep })
    nila = (await newPerson(world, 'Nila')).call
  }
  beforeEach(() => begin())
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const rowsIn = async (table: string) => (await everything(world))[table]?.length

  /** Still there one day before its time, and gone one day after. */
  async function goesAfter(days: number, kind: Kind, count: number, left: () => Promise<unknown>) {
    await forgetTries(world)
    const before = await left()
    await daysPass(world, days - 1)
    expect(countOf(await world.cleanUp(), kind)).toBe(0)
    expect(await left()).toEqual(before)
    await daysPass(world, 2)
    expect(countOf(await world.cleanUp(), kind)).toBe(count)
    expect(await left()).not.toEqual(before)
    expect(countOf(await world.cleanUp(), kind)).toBe(0)
  }

  it.each([undefined, 5])('uploads never used go after their time: %s', async (unusedUploads) => {
    if (unusedUploads !== undefined) await begin({ unusedUploads })
    await uploads(world, nila, jpeg(), JPEG)
    await sends(world, nila, jpeg(), JPEG)
    must(await startMedia(nila, { kind: 'picture', ...JPEG, bytes: 100 }))
    // Half a day either side, so one day can be told from none.
    await daysPass(world, (unusedUploads ?? 1) - 0.5)
    expect(clearedIn(await world.cleanUp())).toEqual([])
    expect(world.files.stored.size).toBe(2)
    await daysPass(world, 1)
    expect(countOf(await world.cleanUp(), 'unusedUploads')).toBe(3)
    expect(world.files.stored.size).toBe(0)
  })

  describe('links', () => {
    const links = () => rowsIn('link')

    it('go some time after they end, not after they were made', async () => {
      const { arjun: asker, thread } = await arjunAsksAppa(world)
      await daysPass(world, LINK_DAYS - 1)
      must(await asker('cancelLink', { threadId: thread.id }))
      await goesAfter(30, 'endedLinks', 1, links)
      expect(must(await asker('seeThread', { threadId: thread.id })).turns).toHaveLength(1)
    })

    it('go when used, and the story stays', async () => {
      const asked = await arjunAsksAppa(world)
      await appaAnswers(world, asked.linkUrl)
      await goesAfter(30, 'endedLinks', 1, links)
      const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
      expect(turns.map(({ kind }) => kind)).toEqual(['question', 'story'])
    })

    it('go when nobody ever opened them, counting from their last day', async () => {
      await arjunAsksAppa(world)
      const { rows } = await world.db.query<{ days: number }>(
        'select extract(epoch from expires_at - now())::float8 / 86400 as days from link',
      )
      await daysPass(world, rows[0]?.days ?? 0)
      await goesAfter(30, 'endedLinks', 1, links)
    })

    it('stay while they can be used', async () => {
      await begin({ endedLinks: 1 })
      const { linkUrl } = await arjunAsksAppa(world)
      await forgetTries(world)
      await daysPass(world, 3)
      expect(clearedIn(await world.cleanUp())).toEqual([])
      must(await world.browser(linkUrl)('seeQuestion', {}))
    })
  })

  it('invitations go after they were answered or ran out, and open ones stay', async () => {
    await begin({ endedLinks: 5 })
    const { arjun: host, circle } = await arjunAsksAppa(world)
    for (const name of ['Diya', 'Kavya', 'Suresh']) must(await invite(host, circle, name))
    await daysPass(world, 3)
    must(await declines(world.browser(), await invitationFor(world, 'Diya')))
    must(await joins(world.browser(), await invitationFor(world, 'Kavya'), { password: 'coffee-at-dawn' }))
    await forgetTries(world)

    await daysPass(world, 3)
    // Three days ago is not yet five, and Suresh can still come.
    expect(countOf(await world.cleanUp(), 'endedLinks')).toBe(0)
    must(await seesInvitation(world.browser(), await invitationFor(world, 'Suresh')))
    await daysPass(world, 3)
    expect(countOf(await world.cleanUp(), 'endedLinks')).toBe(2)
    expect(await rowsIn('invitation')).toBe(1)
    await daysPass(world, 6)
    // His ran out on the seventh day. So did the private link.
    expect(countOf(await world.cleanUp(), 'endedLinks')).toBe(2)
    expect(await rowsIn('invitation')).toBe(0)
  })

  describe('AI jobs', () => {
    it('go once they are done, and everything they made stays, without paying for it again', async () => {
      const family = await aFamily(world)
      const [jobs, paid] = [await rowsIn('job'), world.ai.calls.length]
      expect(jobs).toBeGreaterThan(0)
      await daysPass(world, 6)
      expect(countOf(await world.cleanUp(), 'finishedWork')).toBe(0)

      await daysPass(world, 2)
      const before = await whatTheySee(world, family)
      expect(countOf(await world.cleanUp(), 'finishedWork')).toBe(jobs)
      expect(await rowsIn('job')).toBe(0)
      expect(await whatTheySee(world, family)).toEqual(before)
      await world.tick()
      expect(world.ai.calls).toHaveLength(paid)
    })

    it('leave no sound behind when a story is deleted after they went', async () => {
      const family = await aFamily(world)
      await daysPass(world, 8)
      await world.cleanUp()
      const { turns } = must(await family.appa('seeThread', { threadId: family.threadId }))
      for (const { id, kind } of turns) if (kind !== 'question') must(await family.appa('deleteTurn', { turnId: id }))
      await world.settle()
      const { rows } = await world.db.query<{ path: string }>('select path from media where deleted_at is null')
      expect(world.files.stored).toEqual(new Set(rows.map(({ path }) => path)))
    })

    it('stay longer when they failed, and are not tried again when they go', async () => {
      world.ai.broken.add('transcribe')
      const { arjun: asker, thread } = await appaTellsAStory(world)
      for (let i = 0; i < 5; i += 1) await world.tick()
      world.problems.length = 0
      const paid = world.ai.calls.length
      await goesAfter(30, 'failedWork', 1, () => rowsIn('job'))

      world.ai.broken.clear()
      must(await asker('seeThread', { threadId: thread.id }))
      await world.tick()
      expect(world.ai.calls).toHaveLength(paid)
    })

    it('stay while they are waiting for money or for an answer', async () => {
      world = await createWorld({ dailyLimitPaise: 0 })
      await appaTellsAStory(world)
      await world.settle()
      await daysPass(world, 400)
      const report = await world.cleanUp()
      for (const kind of ['finishedWork', 'failedWork'] as const) expect(countOf(report, kind)).toBe(0)
      expect(await rowsIn('job')).toBe(1)
    })
  })

  it('events that were given up on go after 30 days, and others are never lost', async () => {
    const event = (more: string, values: string) =>
      world.db.exec(`insert into event (kind, thing_id${more}) values ('media_arrived', gen_random_uuid()${values})`)
    await event('', '')
    await event(', set_aside_at', ', now()')
    await goesAfter(30, 'failedWork', 1, () => rowsIn('event'))
    expect(await rowsIn('event')).toBe(1)
  })

  it('records of clean-ups, and of what each day cost, go after 90 days', async () => {
    await world.db.exec('insert into spending (day, paise) values (current_date, 100)')
    expect(clearedIn(await world.cleanUp())).toEqual([])
    const records = (await tablesInUse(world)).filter((name) => name !== 'person')
    expect(records.length, 'the records of the run, and the day').toBeGreaterThanOrEqual(2)
    const count = async () => {
      const all = await everything(world)
      return records.reduce((sum, name) => sum + (all[name]?.length ?? 0), 0)
    }
    const once = await count()
    await daysPass(world, 89)
    expect(countOf(await world.cleanUp(), 'records')).toBe(0)
    expect(await count()).toBeGreaterThanOrEqual(once)
    expect(await rowsIn('spending')).toBe(1)

    await daysPass(world, 2)
    expect(countOf(await world.cleanUp(), 'records')).toBeGreaterThan(0)
    expect(await rowsIn('spending')).toBe(0)
  })

  it('stay for ever when their setting is never', async () => {
    const never = 'never'
    await begin({
      unusedUploads: never,
      lostFiles: never,
      endedLinks: never,
      finishedWork: never,
      failedWork: never,
      records: never,
      quietCircles: never,
    })
    await uploads(world, nila, jpeg(), JPEG)
    await world.files.lose('nobody/knows')
    const asked = await arjunAsksAppa(world)
    must(await asked.arjun('cancelLink', { threadId: asked.thread.id }))
    await daysPass(world, 4000)
    const before = await everything(world)
    expect(clearedIn(await world.cleanUp())).toEqual([])
    const after = await everything(world)
    for (const [table, rows] of Object.entries(before))
      expect(after[table], table).toEqual(expect.arrayContaining(rows))
  })

  it('are never cleared by the regular catch-up, only by a clean-up', async () => {
    const asked = await arjunAsksAppa(world)
    must(await asked.arjun('cancelLink', { threadId: asked.thread.id }))
    await uploads(world, nila, jpeg(), JPEG)
    await world.files.lose('nobody/knows')
    // What a day's checks cost goes by itself, because it says who shared. What was looked at is a record.
    // What open screens have to hear is kept for a day, and goes by itself too.
    await world.db.query('truncate safety_spending, safety_look, change')
    await daysPass(world, 400)
    const sizes = async () => Object.entries(await everything(world)).map(([name, rows]) => [name, rows.length])
    const before = await sizes()
    for (let i = 0; i < 3; i += 1) await world.tick()
    expect(await sizes()).toEqual(before)
    expect(clearedIn(await clearsAll(world))).toEqual(['unusedUploads', 'lostFiles', 'endedLinks'])
  })
})
