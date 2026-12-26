import { beforeEach, expect, it, vi } from 'vitest'
import { updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  casesOf,
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  lookAt,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  takeBackReport,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: SafeFamily
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await safeFamily()
  ;({ first, second } = await twoAdmins(family.world))
})

/** The same picture, once beside words that are held and disputed, and once by itself for everybody to see. */
async function disputedAndACopy() {
  const { world, arjun } = family
  const { postId } = await picturePost(family, 'Mangoes')
  const mediaId = await sends(world, arjun.call, badPicture('Mangoes'), { contentType: 'image/jpeg' })
  const held = await writes(arjun.call, `The jackfruit war ${DOUBTFUL}`, [family.circle], { mediaIds: [mediaId] })
  await world.settle()
  must(await dispute(arjun.call, postOf(held)))
  await world.settle()
  expect((await casesOf(second.call)).map(({ why }) => why)).toEqual(['disputed'])
  return { held, copy: postId, disputed: (await onlyCase(second.call)).id }
}

it('letting a disputed post through does not open a picture that the other admin closed because of a child', async () => {
  const { world, meera } = family
  const { held, copy, disputed } = await disputedAndACopy()
  must(await report(meera.call, postOf(copy), 'child_sexual'))
  await world.settle()
  const child = (await casesOf(first.call)).find(({ why }) => why === 'child')
  must(await decide(first.call, child?.id ?? '', 'closed'))
  await world.settle()

  await decide(second.call, disputed, 'open')
  await world.settle()
  await world.tick()
  expect(await seePost(meera.call, held)).toEqual(NOT_FOUND)
})

it('letting a disputed post through does not open a picture that is closed everywhere by order', async () => {
  const { world, meera } = family
  const { held, copy, disputed } = await disputedAndACopy()
  must(await takeOrder(first.call, postOf(copy)))
  await world.settle()

  await decide(second.call, disputed, 'open')
  await world.settle()
  await world.tick()
  expect(await seePost(meera.call, held)).toEqual(NOT_FOUND)
})

it('a decision about something intimate does not also settle what was said about a child a moment before', async () => {
  const { world, meera, appa } = family
  const { postId } = await picturePost(family, 'the sea')
  must(await report(meera.call, postOf(postId), 'intimate'))
  const { id, why } = await onlyCase(first.call)
  expect(why).toBe('reported')
  must(await lookAt(first.call, id))
  // Meera says something more serious while the first admin still reads what they opened.
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  await decide(first.call, id, 'open')
  await world.settle()
  expect((await casesOf(second.call)).map((one) => one.why)).toEqual(['child'])
  expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
})

it('what its author has taken back is no longer an admin’s to read or to decide', async () => {
  const { arjun, circle } = family
  const post = await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await arjun.call('unsharePost', { postId: post, circleId: circle.id }))
  const [waits, look] = [await casesOf(first.call), await lookAt(first.call, id)]
  expect({ waits, look }).toEqual({ waits: [], look: NOT_FOUND })
  expect(await decide(first.call, id, 'open')).toEqual(NOT_FOUND)
})

it('once a report is taken back and the post is open again, an admin no longer reads it', async () => {
  const { world, meera, appa } = family
  const { postId } = await picturePost(family, 'the sea')
  const said = must(await report(meera.call, postOf(postId), 'intimate'))
  const { id } = await onlyCase(first.call)
  must(await takeBackReport(meera.call, said.id))
  await world.settle()
  must(await seePost(appa.call, postId))
  expect(await casesOf(first.call)).toEqual([])
  expect(await lookAt(first.call, id)).toEqual(NOT_FOUND)
})

it('an order about a person closes the name that others see, also while a new one waits', async () => {
  const { world, arjun, meera, circle } = family
  const names = async () =>
    must(await meera.call('seeCircle', { circleId: circle.id })).members.find(({ id }) => id === arjun.id)?.name
  must(await updateProfile(arjun.call, { name: `Arun ${DOUBTFUL}`, language: 'en-IN', city: null, timeZone: null }))
  await world.settle()
  expect(await names()).toBe('Arjun')
  expect(must(await takeOrder(first.call, { kind: 'person', id: arjun.id }))).toMatchObject({ decision: 'closed' })
  await world.settle()
  expect(await names()).toBe('?')
})

it('the same for the name of a circle', async () => {
  const { world, arjun, meera, circle } = family
  must(await arjun.call('changeCircle', { circleId: circle.id, name: `The Ramans ${DOUBTFUL}` }))
  await world.settle()
  must(await takeOrder(first.call, { kind: 'circle', id: circle.id }))
  expect(must(await meera.call('seeCircle', { circleId: circle.id })).name).toBe('?')
})

it('an order takes the picture away that others see, not only the one that waits', async () => {
  const { world, arjun, meera, circle } = family
  const about = { name: 'Arjun', language: 'en-IN', city: null, timeZone: null }
  const mediaId = await sends(world, arjun.call, badPicture('Mangoes'), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { ...about, pictureId: mediaId }))
  await world.settle()
  const seen = async () =>
    must(await meera.call('seeCircle', { circleId: circle.id })).members.find(({ id }) => id === arjun.id)
  const before = JSON.stringify(await seen())
  expect(before).toContain(mediaId)
  must(await updateProfile(arjun.call, { ...about, pictureId: mediaId, name: `Arun ${DOUBTFUL}` }))
  await world.settle()
  must(await takeOrder(first.call, { kind: 'person', id: arjun.id }))
  expect(JSON.stringify(await seen())).not.toContain(mediaId)
})

it('changing it back after an admin closed it opens nothing', async () => {
  const { world, arjun, meera } = family
  const post = await disputedPost(family)
  must(await decide(first.call, (await onlyCase(first.call)).id, 'closed'))
  must(await changePost(arjun.call, post, { text: 'Good morning' }))
  must(await changePost(arjun.call, post, { text: `The jackfruit war ${DOUBTFUL}` }))
  await world.settle()
  expect(await seePost(meera.call, post)).toEqual(NOT_FOUND)
})
