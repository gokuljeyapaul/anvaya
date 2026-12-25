import { afterEach, beforeEach, expect, it } from 'vitest'
import { updateProfile } from '../support/circles'
import { sends } from '../support/media'
import { must } from '../support/people'
import { jpeg } from '../support/made/jpeg'
import { BAD, picturePost, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { seePost } from '../support/timelines'

/** SPEC 21.4 and 21.16: a file closes with what it is in, and nothing else closes with it. */
let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

const PROFILE = { language: 'en-IN', city: null, timeZone: null } as const

it('while a new name is held, everybody still opens the picture from before', async () => {
  const { world, arjun, meera } = family
  const pictureId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { ...PROFILE, name: 'Arjun', pictureId }))
  await world.settle()
  must(await meera.call('seeMedia', { mediaId: pictureId }))
  must(await updateProfile(arjun.call, { ...PROFILE, name: `Arjun ${BAD}`, pictureId }))
  await world.settle()
  expect.soft(await meera.call('seeMedia', { mediaId: pictureId })).toMatchObject({ ok: true })
  expect.soft(await arjun.call('seeMedia', { mediaId: pictureId })).toMatchObject({ ok: true })
})

it('whoever takes back a post before it was checked keeps their pictures', async () => {
  const { world, arjun, circle } = family
  world.safety.broken.add('look')
  const { mediaId, postId } = await picturePost(family, 'a garden')
  must(await arjun.call('unsharePost', { postId, circleId: circle.id }))
  world.safety.broken.delete('look')
  await world.db.query('update safety_check set next_try_at = now()')
  await world.tick()
  await world.settle()
  world.problems.length = 0
  must(await seePost(arjun.call, postId))
  expect(await arjun.call('seeMedia', { mediaId })).toMatchObject({ ok: true })
})
