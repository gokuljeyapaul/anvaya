import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { NOTHING, watches } from '../support/calm'
import { newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { deletePost, seePost, seePostSharing, sharePostWith, writes } from '../support/timelines'
import { realDatabase, transaction } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()

describe('sharing calmly, and two things at once', () => {
  let outside: Outside
  let server: Server
  let arjun: Someone
  let meera: Someone
  let circle: Awaited<ReturnType<typeof family>>

  async function family() {
    const made = must(await startAlone(arjun.call, 'Raman family'))
    await joins(meera)(made)
    return made
  }
  /** As joining does it: the circle first, in the way that no two can hold at once. */
  const joins = (someone: Someone) => (home: { id: string }) =>
    transaction(database().pool, async (tx) => {
      await tx.query('select 1 from circle where id = $1 for no key update', [home.id])
      await tx.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
        home.id,
        someone.id,
      ])
    })

  beforeEach(async () => {
    await database().pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ')
      || ' cascade' from pg_tables where schemaname = 'public'); end $$`)
    outside = createOutside(database())
    server = outside.startServer({ shareWaitMinutes: 10 })
    ;[arjun, meera] = [await newPerson(server, 'Arjun'), await newPerson(server, 'Meera')]
    circle = await family()
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  it.each([
    ['joins first: the yes counts no more', true],
    ['joins after: it was shared, and waits', false],
  ])('somebody %s', async (_, isFirst) => {
    const kavya = await newPerson(server, 'Kavya')
    const postId = await writes(arjun.call, 'My diary')
    const { mark } = must(await seePostSharing(arjun.call, postId, circle))
    const shared: Result<object>[] = []
    const shares = async () => shared.push(await sharePostWith(arjun.call, postId, circle, mark))
    const comes = () => joins(kavya)(circle)
    await inLine(database(), { table: 'circle', id: circle.id }, ...(isFirst ? [comes, shares] : [shares, comes]))
    expect(shared).toMatchObject([isFirst ? { ok: false, error: 'look_again' } : { ok: true }])
    expect(must(await seePost(arjun.call, postId)).waits ?? []).toHaveLength(isFirst ? 0 : 1)
  })

  it('a change that is saved later than another, but began before it, is still heard, and once', async () => {
    const [early, late] = [await writes(arjun.call, 'One', [circle]), await writes(arjun.call, 'Two', [circle])]
    await server.settle()
    const hears = await watches(meera.call)
    const heard: string[] = []
    const gone = async () => heard.push(...(await hears()).gone.map(({ id }) => id))
    await transaction(database().pool, async (tx) => {
      const change = `insert into change (person_id, what, kind, thing_id) values ($1, 'gone', 'post', $2)`
      await tx.query(change, [meera.id, crypto.randomUUID()])
      must(await deletePost(arjun.call, late))
      await gone()
      expect(heard.filter((id) => id === late).length).toBeLessThanOrEqual(1)
      await tx.query(change, [meera.id, early])
      // Gone for her in the same change that says so.
      await tx.query('delete from post_circle where post_id = $1', [early])
    })
    await gone()
    expect(heard.filter((id) => id === early || id === late).toSorted()).toEqual([early, late].toSorted())
    expect(await hears()).toMatchObject(NOTHING)
  })
})
