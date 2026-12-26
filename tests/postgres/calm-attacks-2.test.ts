import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { NOTHING, watches } from '../support/calm'
import { leaveCircle, newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { changePost, seePost, seePostSharing, sharePostWith, unsharePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()

describe('two phones at the same moment', () => {
  let outside: Outside
  let server: Server
  let arjun: Someone
  let meera: Someone
  let circle: { id: string }
  let postId: string
  let mark: string

  beforeEach(async () => {
    await database().pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ')
      || ' cascade' from pg_tables where schemaname = 'public'); end $$`)
    outside = createOutside(database())
    server = outside.startServer({ shareWaitMinutes: 10 })
    ;[arjun, meera] = [await newPerson(server, 'Arjun'), await newPerson(server, 'Meera')]
    circle = must(await startAlone(arjun.call, 'Raman family'))
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`, [
      circle.id,
      meera.id,
    ])
    postId = await writes(arjun.call, 'My diary')
    mark = must(await seePostSharing(arjun.call, postId, circle as never)).mark
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  const shares = () => sharePostWith(arjun.call, postId, circle as never, mark)
  const stops = () => unsharePost(arjun.call, postId, circle as never)
  const rows = async () =>
    (await database().pool.query<{ waits: boolean }>('select shared_at > now() as waits from post_circle')).rows

  it('the same yes, sent twice, shares it once and waits once', async () => {
    const said: Result<object>[] = []
    const again = async () => said.push(await shares())
    await inLine(database(), { table: 'post', id: postId }, again, again)
    expect(said).toMatchObject([{ ok: true }, { ok: true }])
    expect(await rows()).toEqual([{ waits: true }])
  })

  it('a yes that is sent again and comes in after the stop shares nothing', async () => {
    must(await shares())
    const hears = await watches(meera.call)
    await inLine(database(), { table: 'post', id: postId }, stops, shares)
    expect(await hears()).toMatchObject(NOTHING)
    expect(await rows()).toEqual([])
  })

  it('a stop and a change leave nothing shared, in either order', async () => {
    const changes = () => changePost(arjun.call, postId, { text: 'Other words' })
    must(await shares())
    await inLine(database(), { table: 'post', id: postId }, stops, changes)
    expect(await rows()).toEqual([])
    mark = must(await seePostSharing(arjun.call, postId, circle as never)).mark
    must(await shares())
    await inLine(database(), { table: 'post', id: postId }, changes, stops)
    expect(await rows()).toEqual([])
  })

  it.each(['shares first', 'leaves first'])('nothing is left waiting when its author leaves: %s', async (order) => {
    const leaves = async () => must(await leaveCircle(arjun.call, circle as never))
    const both = order === 'shares first' ? [shares, leaves] : [leaves, shares]
    await inLine(database(), { table: 'circle', id: circle.id }, ...both)
    expect(await rows()).toEqual([])
    expect((await seePost(meera.call, postId)).ok).toBe(false)
  })
})
