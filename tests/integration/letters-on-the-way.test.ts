import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { relativeIn } from '../support/circles'
import {
  BERLIN,
  circleTimelineOf,
  goingTo,
  has,
  letterWorld,
  livesIn,
  removeLetter,
  seeEnvelopes,
  seeLetter,
  seeLetters,
  sendLetter,
  takeBack,
  timelineOf,
  twoWriters,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends } from '../support/media'
import { must } from '../support/people'
import { atHome } from '../support/home'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const LANDED = { ok: false, error: 'letter_landed' }
const SECRET = 'Your train ticket is inside'

let world: LetterWorld
let family: Writers

beforeEach(async () => {
  world = await letterWorld('2027-01-10T06:30:00.000Z')
  family = await twoWriters(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

describe('a chosen time', () => {
  it('lands exactly then', async () => {
    const { arjun, meera, circle } = family
    const at = world.clock.in({ hours: 14 })
    const { deliveries } = must(await writeTo(arjun.call, circle, meera, SECRET, { at }))
    // Already the next day in Singapore.
    expect(deliveries).toMatchObject([{ landsAt: at, landsOn: '2027-01-11', status: 'on_its_way' }])
    world.clock.pass({ hours: 13, minutes: 59, seconds: 59.999 })
    expect(await has(meera.call)).toEqual({ letters: [], coming: 1 })
    world.clock.set(at)
    expect(await has(meera.call)).toEqual({ letters: [SECRET], coming: 0 })
  })

  it('is at least a minute and at most a year away', async () => {
    const { arjun, meera, circle } = family
    const { in: later } = world.clock
    const wrong = [
      { at: later({ seconds: 59.999 }) },
      { at: later({ days: -1 }) },
      { at: later({ days: 367 }) },
      { at: 'tomorrow' },
      { at: '2027-02-30T09:00:00.000Z' },
      {},
      'soon',
      null,
    ]
    const to = { personId: meera.id }
    for (const sendAs of wrong) {
      expect(await sendLetter(arjun.call, circle, { to, text: SECRET, sendAs }), JSON.stringify(sendAs)).toEqual(
        INVALID,
      )
    }
    must(await writeTo(arjun.call, circle, meera, SECRET, { at: later({ seconds: 60 }) }))
    must(await writeTo(arjun.call, circle, meera, SECRET, { at: later({ days: 365 }) }))
  })
})

describe('until it lands', () => {
  let id: string
  let mediaId: string
  let before: string

  /** Everything Meera can ask for that doesn't promise to tell her about letters. */
  const elsewhere = async () => {
    const { meera, circle } = family
    const seen = [await atHome(meera.call), await meera.call('seeCircle', { circleId: circle.id })]
    return JSON.stringify([...seen, await circleTimelineOf(meera.call, circle)])
  }

  beforeEach(async () => {
    const { arjun, meera, circle } = family
    before = await elsewhere()
    mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
    const letter = { to: { personId: meera.id }, text: SECRET, mediaIds: [mediaId], sendAs: 'post' }
    ;({ id } = must(await sendLetter(arjun.call, circle, letter)))
    await world.settle()
  })
  const envelope = () => ({
    id,
    from: { personId: family.arjun.id, name: 'Arjun' },
    onItsWay: true,
    landsOn: '2027-01-13',
  })

  it('shows only that it is coming, from whom, and the day', async () => {
    const { meera } = family
    expect(must(await seeEnvelopes(meera.call))).toEqual({ items: [envelope()], next: null })
    expect(must(await seeLetters(meera.call))).toEqual({ items: [], next: null })
    expect(await timelineOf(meera.call)).toEqual({ items: [], next: null })
    expect(await seeLetter(meera.call, id)).toEqual(HIDDEN)
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)
    expect(await removeLetter(meera.call, id)).toEqual(HIDDEN)
    expect(await takeBack(meera.call, id)).toEqual(HIDDEN)
    expect(await elsewhere()).toBe(before)
  })

  // Even fields the web client would throw away.
  it('says no more than that in the answer itself', async () => {
    const cookie = world.cookieOf(family.meera.call)
    for (const path of [
      '/envelopes',
      '/letters',
      '/me/timeline',
      '/letters?order=happened',
      '/me/timeline?order=happened',
    ]) {
      const response = await world.send('GET', path, { cookie })
      expect([path, response.status]).toEqual([path, 200])
      const answer = await response.text()
      expect(answer).not.toMatch(/train|2027-01-10|2027-01-13T|image|picture/u)
      expect(answer).not.toContain(mediaId)
    }
  })

  it('is told to nobody else, and whoever sent it reads only how many are going', async () => {
    const { arjun, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    expect(must(await seeEnvelopes(kavya.call))).toEqual({ items: [], next: null })
    expect(must(await seeEnvelopes(arjun.call))).toEqual({ items: [], next: null, sentOnTheWay: 1 })
  })

  it('shows its sender all of it, on the day it was sent', async () => {
    const { arjun } = family
    const letter = must(await seeLetter(arjun.call, id))
    expect(letter).toMatchObject({ text: SECRET, media: [{ id: mediaId }], sentAt: '2027-01-10T06:30:00.000Z' })
    expect(letter.deliveries).toMatchObject([{ status: 'on_its_way', landsOn: '2027-01-13' }])
    const { items } = await timelineOf(arjun.call)
    expect(items).toMatchObject([{ id, kind: 'letter', arrivedAt: '2027-01-10T06:30:00.000Z' }])
    expect(items[0]?.letter).toEqual(letter)
    expect(await opens(world, arjun.call, mediaId)).not.toBeNull()
  })

  it('opens for its reader the moment it lands, dated then', async () => {
    const { meera } = family
    world.clock.set('2027-01-13T01:00:00.000Z')
    const { items } = await timelineOf(meera.call)
    expect(must(await seeEnvelopes(meera.call)).items).toEqual([])
    expect(items).toMatchObject([{ id, kind: 'letter', arrivedAt: '2027-01-13T01:00:00.000Z' }])
    expect(items[0]?.letter).toMatchObject({ text: SECRET, media: [{ id: mediaId }], deliveries: null })
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
  })

  it('can be taken back, and then there never was a letter', async () => {
    const { arjun, meera } = family
    world.clock.set('2027-01-13T00:59:59.999Z')
    must(await takeBack(arjun.call, id))
    await world.settle()
    world.clock.pass({ days: 1 })
    await world.tick()
    for (const { call } of [arjun, meera]) {
      expect(await seeLetter(call, id)).toEqual(HIDDEN)
      expect(await has(call)).toEqual({ letters: [], coming: 0 })
      expect((await timelineOf(call)).items).toEqual([])
      expect(await seeMedia(call, mediaId)).toEqual(HIDDEN)
    }
    expect(world.files.stored.size).toBe(0)
    expect(world.email.sent).toEqual([])
    expect(await takeBack(arjun.call, id)).toEqual(HIDDEN)
  })

  // Its sender takes it back instead. Removing their copy would leave it on its way with nobody to stop it.
  it('stays with its sender, who cannot remove only their own copy yet', async () => {
    const { arjun, meera } = family
    expect(await removeLetter(arjun.call, id)).toEqual(INVALID)
    expect(must(await seeLetter(arjun.call, id)).text).toBe(SECRET)
    expect(await has(meera.call)).toEqual({ letters: [], coming: 1 })
    world.clock.set('2027-01-13T01:00:00.000Z')
    must(await removeLetter(arjun.call, id))
    expect(await has(meera.call)).toEqual({ letters: [SECRET], coming: 0 })
  })

  it('cannot be taken back from the moment it lands, even if no worker has run', async () => {
    const { arjun, meera } = family
    world.clock.set('2027-01-13T01:00:00.000Z')
    expect(await takeBack(arjun.call, id)).toEqual(LANDED)
    expect(await has(meera.call)).toEqual({ letters: [SECRET], coming: 0 })
  })
})

it('a letter to everyone cannot be taken back once it has landed for anybody', async () => {
  const { arjun, circle } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  await livesIn(kavya.call, 'Kavya', BERLIN)
  const { id } = must(await writeToAll(arjun.call, circle, SECRET, 'post'))
  world.clock.set('2027-01-13T01:00:00.000Z')
  expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed', Kavya: 'on_its_way' })
  expect(await takeBack(arjun.call, id)).toEqual(LANDED)
  expect(await has(kavya.call)).toEqual({ letters: [], coming: 1 })
})
