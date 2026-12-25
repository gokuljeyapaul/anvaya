import { afterEach, beforeEach, expect, it } from 'vitest'
import { updateProfile } from '../support/circles'
import { sends } from '../support/media'
import { createMemory, put, seeMemory, shareMemory, unshareMemory } from '../support/memories'
import { must } from '../support/people'
import { jpeg } from '../support/made/jpeg'
import { BAD, NOT_FOUND, picturePost, postOf, report, safeFamily } from '../support/safety'
import type { Checked, SafeFamily } from '../support/safety'
import { changePost, seePost, sharePost, writes } from '../support/timelines'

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

it('a picture that two people reported stays closed, also beside a new name', async () => {
  const { world, arjun, meera, appa } = family
  const pictureId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { ...PROFILE, name: 'Arjun', pictureId }))
  await world.settle()
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }, 'child_sexual'))
  for (const name of ['Arjun', 'Arjun Raman']) {
    must(await updateProfile(arjun.call, { ...PROFILE, name, pictureId }))
    await world.settle()
    for (const { call } of [arjun, meera]) expect(await call('seeMedia', { mediaId: pictureId })).toEqual(NOT_FOUND)
  }
})

it('what was taken back before it was checked is checked anew when it is shared again, and opens', async () => {
  const { world, arjun, meera, circle } = family
  world.safety.broken.add('look')
  const { mediaId, postId } = await picturePost(family, 'a garden')
  const inAlbum = await sends(world, arjun.call, jpeg({ seen: 'the lake' }), { contentType: 'image/jpeg' })
  const album = { title: 'Album', things: [put('media', inAlbum)], circleIds: [circle.id] }
  const { id: memoryId } = must(await createMemory(arjun.call, album))
  must(await arjun.call('unsharePost', { postId, circleId: circle.id }))
  must(await unshareMemory(arjun.call, memoryId, circle))
  world.safety.broken.delete('look')
  await world.db.query('update safety_check set next_try_at = now()')
  await world.tick()
  for (const id of [mediaId, inAlbum]) must(await arjun.call('seeMedia', { mediaId: id }))

  must(await sharePost(arjun.call, postId, circle))
  must(await shareMemory(arjun.call, memoryId, circle))
  await world.settle()
  must(await seePost(meera.call, postId))
  must(await seeMemory(meera.call, memoryId))
  for (const id of [mediaId, inAlbum]) must(await meera.call('seeMedia', { mediaId: id }))
  world.problems.length = 0
})

it('its author can’t tell what people reported from what the check closed', async () => {
  const { world, arjun, meera, appa, circle } = family
  const checkOf = async (id: string) => (must(await seePost(arjun.call, id)) as Checked).check
  const reported = await writes(arjun.call, 'At the beach', [circle])
  const found = await writes(arjun.call, 'At the lake', [circle])
  await world.settle()
  for (const { call } of [meera, appa]) must(await report(call, postOf(reported)))
  must(await changePost(arjun.call, found, { text: `At the lake ${BAD}` }))
  await world.settle()
  expect(await checkOf(reported)).toMatchObject({ status: 'held' })
  expect(await checkOf(reported)).toEqual(await checkOf(found))
})
