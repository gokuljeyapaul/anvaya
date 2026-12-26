import { expect, it, vi } from 'vitest'
import { drops, watches } from '../support/calm'
import { leaveCircle, relativeIn, seeProfile, setRole, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { M4A } from '../support/made/voices'
import { seeMedia, sends } from '../support/media'
import { appaIn, arjunIn, arjunStartsACircle, ask, must } from '../support/people'
import { badPicture, mark, NOT_FOUND, picturePost, postOf, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { sharedTwice } from '../support/strangers'
import { seePost } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

/** Fine by the usual mark, and not by the strictest. */
const NOT_CLEARLY = `a child at the beach ${mark('child_sexual', 0.04)}`

const linkTo = async ({ call }: Someone, mediaId: string) => must(await seeMedia(call, mediaId)).url ?? ''
const plays = async ({ world }: Pick<SafeFamily, 'world'>, link: string) => (await world.files.open(link)) !== null
const pictureIn = async ({ call }: Someone, postId: string) => must(await seePost(call, postId)).media[0]?.id ?? ''

it('what closes because the same file was reported elsewhere goes from open screens there, and its links end', async () => {
  const family = await safeFamily()
  const { strangers, ours, theirs } = await sharedTwice(family, NOT_CLEARLY)
  const { ravi } = strangers
  const pictureId = await pictureIn(ravi, theirs)
  const link = await linkTo(ravi, pictureId)
  const hears = await watches(ravi.call)
  must(await report(family.meera.call, postOf(ours), 'child_sexual'))
  await family.world.settle()
  expect(await seePost(ravi.call, theirs)).toEqual(NOT_FOUND)
  expect(drops(await hears(), theirs)).toBe(true)
  expect(await plays(family, link)).toBe(false)
})

it('a face that closes with the file goes from open screens, and its links end', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours } = await sharedTwice(family, NOT_CLEARLY)
  const { ravi, lakshmi } = strangers
  const faceId = await sends(world, lakshmi.call, badPicture(NOT_CLEARLY), { contentType: 'image/jpeg' })
  const { name, language, city, timeZone } = must(await seeProfile(lakshmi.call))
  must(await updateProfile(lakshmi.call, { name, language, city, timeZone, pictureId: faceId }))
  await world.settle()
  const link = await linkTo(ravi, faceId)
  const hears = await watches(ravi.call)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  expect(await seeMedia(ravi.call, faceId)).toEqual(NOT_FOUND)
  expect((await hears()).startAnew).toBe(true)
  expect(await plays(family, link)).toBe(false)
})

it('a picture that is reported ends for its author too, who can’t open it any more', async () => {
  const family = await safeFamily()
  const { world, arjun, meera } = family
  const { postId, mediaId } = await picturePost(family, 'the garden')
  await world.settle()
  const link = await linkTo(arjun, mediaId)
  must(await report(meera.call, postOf(postId), 'intimate'))
  await world.settle()
  expect(await seeMedia(arjun.call, mediaId)).toEqual(NOT_FOUND)
  expect(await plays(family, link)).toBe(false)
})

it.each(['leaves', 'no longer runs the circle'])(
  'a private link plays nothing once whoever made it %s',
  async (how) => {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
    const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
    world.upload(uploadUrl)
    const question = { kind: 'audio', audioId } as const
    const { linkUrl } = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true }),
    )
    await world.settle()
    const holder = world.browser(linkUrl)
    const link = must(await holder('seeQuestion', {})).originalUrl ?? ''
    expect(await plays({ world }, link)).toBe(true)
    if (how === 'leaves') must(await leaveCircle(arjun, circle))
    else must(await setRole(meera.call, circle, arjunIn(circle), 'member'))
    await world.settle()
    expect(await holder('seeQuestion', {})).toMatchObject({ ok: false })
    expect(await plays({ world }, link)).toBe(false)
  },
)
