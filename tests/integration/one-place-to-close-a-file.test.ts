import { expect, it } from 'vitest'
import { createClosedFiles } from '../../api/src/core/safety/closed-files'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { must } from '../support/people'
import { NOT_FOUND, postOf, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { sharedTwice } from '../support/strangers'
import { seePost } from '../support/timelines'

/** What an admin will say of a file, before there are admins. */
const GREETING = 'Good morning with flowers'
async function known({ world }: SafeFamily, id: string) {
  const { rows } = await world.db.query<{ path: string }>(
    'select path from media join post_media on media_id = media.id where post_id = $1',
    [id],
  )
  const query = async (sql: string, values?: unknown[]) => (await world.db.query(sql, values)).rows
  return { path: rows[0]?.path ?? '', closed: createClosedFiles({ query } as DatabasePort) }
}

it('“it was fine” opens it again, but only once nothing else says otherwise', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const { path, closed } = await known(family, ours)
  const other = await known(family, theirs)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  must(await report(strangers.ravi.call, postOf(theirs), 'child_sexual'))
  await world.settle()
  const again = await strangers.share(GREETING)
  await closed.decide(path, ours, 'fine', 'child_sexual')
  await world.tick()
  expect(await seePost(strangers.ravi.call, again)).toEqual(NOT_FOUND)
  await closed.decide(other.path, theirs, 'fine', 'child_sexual')
  await world.tick()
  must(await seePost(strangers.ravi.call, again))
})

it('an order closes every copy, keeps none of them for the police, and can be lifted', async () => {
  const family = await safeFamily()
  const { world } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const { path, closed } = await known(family, ours)
  await closed.decide(path, ours, 'closed', null)
  await world.tick()
  expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  expect((await world.db.query('select 1 from child_case')).rows).toEqual([])
  await closed.decide(path, ours, 'fine', null)
  await world.tick()
  must(await seePost(strangers.ravi.call, theirs))
})

it('only what was reported is kept under somebody’s name, not a copy that closes with it', async () => {
  const family = await safeFamily()
  const { world, arjun, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const { closed, path } = await known(family, ours)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await closed.decide(path, ours, 'closed', 'child_sexual')
  await world.tick()
  expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  const { rows } = await world.db.query('select author_id as author from child_case')
  expect(rows).toEqual([{ author: arjun.id }])
})
