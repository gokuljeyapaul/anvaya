import { beforeEach, expect, it, vi } from 'vitest'
import { createClosedFiles } from '../../api/src/core/safety/closed-files'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { updateProfile } from '../support/circles'
import { everything } from '../support/housekeeping'
import { sends } from '../support/media'
import { must } from '../support/people'
import { badPicture, NOT_FOUND, picturePost, postOf, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { sharedTwice, strangersTo } from '../support/strangers'
import { seePost } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
const GREETING = 'Good morning with flowers'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})

it('whoever shares again what a look had found is kept for the police too, not only the first', async () => {
  const { world, arjun } = family
  const strangers = await strangersTo(family)
  const found = 'planted [[child_sexual:0.9]]'
  await picturePost(family, found)
  await world.settle()
  await strangers.share(found)
  await world.settle()
  const cases = (await everything(world)).child_case ?? []
  for (const { name, id } of [
    { name: 'the first', id: arjun.id },
    { name: 'the second', id: strangers.lakshmi.id },
  ])
    expect(
      cases.filter((row) => row.includes(`"author_id": "${id}"`)),
      name,
    ).toHaveLength(1)
})

it('a reported picture is closed for that circle as its author’s own picture too', async () => {
  const { world, arjun, meera, appa } = family
  const pictureId = await sends(world, arjun.call, badPicture(GREETING), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId }))
  const { postId } = await picturePost(family, GREETING)
  await world.settle()
  must(await appa.call('seeMedia', { mediaId: pictureId }))
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  await world.settle()
  await world.tick()
  expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
  expect(await appa.call('seeMedia', { mediaId: pictureId })).toEqual(NOT_FOUND)
})

it('an order that was lifted leaves one person’s report as the report of one', async () => {
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  must(await seePost(strangers.ravi.call, theirs))
  const { rows } = await world.db.query<{ path: string }>(
    'select path from media join post_media on media_id = media.id where post_id = $1',
    [theirs],
  )
  const query = async (sql: string, values?: unknown[]) => (await world.db.query(sql, values)).rows
  const closed = createClosedFiles({ query } as DatabasePort)
  for (const state of ['closed', 'fine'] as const) {
    await closed.decide(rows[0]?.path ?? '', theirs, state, null)
    await world.tick()
  }
  must(await seePost(strangers.ravi.call, theirs))
})
