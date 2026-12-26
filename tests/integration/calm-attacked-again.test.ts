import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { calmFamily, drops, NOTHING, seeChanges, watches } from '../support/calm'
import type { CalmFamily, Changes } from '../support/calm'
import { updateChild } from '../support/children'
import { leaveCircle, seeProfile, send, setRole, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { seeMedia, sends } from '../support/media'
import { M4A } from '../support/made/voices'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { NOT_FOUND } from '../support/safety'
import { changePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})

/** Whether a screen that was told this asks again for what it shows. */
const looksAgain = (said: Changes, id: string) => said.hasNew || drops(said, id)

describe('a nickname that is still on somebody’s screen', () => {
  async function postForHer({ world, meera, appa, circle, childId }: CalmFamily) {
    world.change({ shareWaitMinutes: 0 })
    const postId = await writes(meera.call, 'At the zoo', [circle], { forChildId: childId })
    await world.settle()
    world.change({ shareWaitMinutes: 10 })
    expect(must(await seePost(appa.call, postId))).toMatchObject({ forChild: { name: 'Kuttima' } })
    return { postId, hears: await watches(appa.call) }
  }

  it('goes from there when the child is taken off the post', async () => {
    const { postId, hears } = await postForHer(family)
    must(await changePost(family.meera.call, postId, { forChildId: null }))
    await family.world.settle()
    expect(must(await seePost(family.appa.call, postId))).not.toHaveProperty('forChild')
    expect(looksAgain(await hears(), postId)).toBe(true)
  })

  it('goes from there when her parent corrects it, as when it was her real name', async () => {
    const { postId, hears } = await postForHer(family)
    must(await updateChild(family.meera.call, family.childId, { name: 'Ammu', ageBand: '4-6' }))
    await family.world.settle()
    expect(must(await seePost(family.appa.call, postId))).toMatchObject({ forChild: { name: 'Ammu' } })
    expect(looksAgain(await hears(), postId)).toBe(true)
  })
})

describe('somebody’s face', () => {
  async function faceOf({ call }: Someone): Promise<string> {
    const faceId = await sends(family.world, call, jpeg(), { contentType: 'image/jpeg' })
    const { name, language, city, timeZone } = must(await seeProfile(call))
    must(await updateProfile(call, { name, language, city, timeZone, pictureId: faceId }))
    await family.world.settle()
    return faceId
  }
  const linkTo = async (call: Call, mediaId: string) => must(await seeMedia(call, mediaId)).url ?? ''

  it('opens no longer for a circle they have left, and screens there hear of it', async () => {
    const { world, arjun, meera, circle } = family
    must(await setRole(arjun.call, circle, meera.id, 'core'))
    const faceId = await faceOf(meera)
    const link = await linkTo(arjun.call, faceId)
    const hears = await watches(arjun.call)
    must(await leaveCircle(meera.call, circle))
    await world.settle()
    expect(await seeMedia(arjun.call, faceId)).toEqual(NOT_FOUND)
    expect.soft((await world.files.open(link)) !== null).toBe(false)
    const said = await hears()
    expect(said.startAnew || said.hasNew || said.gone.length > 0).toBe(true)
  })
})

interface Ends {
  arjun: Call
  threadId: string
  circleId: string
  personId: string
}

describe('what a private link plays', () => {
  it.each([
    ['the link is cancelled', ({ arjun, threadId }: Ends) => send(arjun, 'cancelLink', { threadId })],
    [
      'the one it was for is taken out',
      ({ arjun, circleId, personId }: Ends) => send(arjun, 'removeMember', { circleId, personId }),
    ],
  ])('stops when %s', async (_, ends) => {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
    world.upload(uploadUrl)
    const [circleId, tellerId] = [circle.id, appaIn(circle)]
    const question = { kind: 'audio', audioId } as const
    const { linkUrl, thread } = must(await ask(arjun, { circleId, tellerId, question, withoutJoining: true }))
    const holder = world.browser(linkUrl)
    const { originalUrl } = must(await holder('seeQuestion', {}))
    const plays = async () => (await world.files.open(originalUrl ?? '')) !== null
    expect(await plays()).toBe(true)
    must(await ends({ arjun, threadId: thread.id, circleId, personId: tellerId }))
    await world.settle()
    expect(await holder('seeQuestion', {})).toMatchObject({ ok: false })
    expect(await plays()).toBe(false)
  })
})

it('a wait that is stopped, and everything else that nobody saw, is told to nobody', async () => {
  const { arjun, meera, circle, childId } = family
  const hears = await watches(arjun.call)
  const postId = await writes(meera.call, 'Soon', [circle], { forChildId: childId })
  must(await changePost(meera.call, postId, { forChildId: null }))
  expect(await hears()).toMatchObject(NOTHING)
  // The nickname stands in the list of children who are here, so only that is new.
  must(await updateChild(meera.call, childId, { name: 'Ammu', ageBand: '4-6' }))
  expect(await hears()).toMatchObject({ ...NOTHING, hasNew: true })
  must(await seeChanges(arjun.call))
})
