import { contract } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPerson, relativeIn, startAlone } from '../support/circles'
import { hoursPass } from '../support/events'
import {
  circleTimelineOf,
  has,
  letterWorld,
  removeLetter,
  seeEnvelopes,
  seeLetter,
  seeLetters,
  sendLetter,
  takeBack,
  timelineOf,
  twoWriters,
  withAppa,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { deleteMedia, opens, seeMedia, sends, uploads } from '../support/media'
import { arjunInvitesPaati, must, PAATI_LOGIN } from '../support/people'
import { createPost } from '../support/timelines'
import { accepts, joins } from '../support/invitations'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const JPEG = { contentType: 'image/jpeg' }
const MANGOES = 'The mangoes came.'

it.each([
  ['sendLetter', 'POST', '/letters', 'circle'],
  ['seeLetter', 'GET', '/letters/:letterId', 'letter'],
  ['takeBackLetter', 'DELETE', '/letters/:letterId', 'letter'],
  ['removeLetter', 'DELETE', '/letters/:letterId/copy', 'letter'],
])('offers %s as %s %s, for people who may', (name, method, path, thing) => {
  const all = new Map<string, unknown>(Object.entries(contract))
  expect(all.get(name)).toMatchObject({ method, path, access: { who: 'member', thing } })
})

describe('sending a letter at once', () => {
  let world: LetterWorld
  let family: Writers

  beforeEach(async () => {
    world = await letterWorld()
    family = await twoWriters(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('reaches one person, and shows each of them what is theirs to see', async () => {
    const { arjun, meera, circle } = family
    const sentAt = world.clock.now().toISOString()
    const sent = must(await writeTo(arjun.call, circle, meera, MANGOES))
    const from = { personId: arjun.id, name: 'Arjun' }
    const to = { personId: meera.id, name: 'Meera' }
    const letter = { id: sent.id, from, to, circles: [], text: MANGOES, media: [], sentAt }
    const [delivery] = sent.deliveries ?? []
    expect(delivery).toMatchObject({ person: to, status: 'landed', landsAt: sentAt })
    expect(sent).toEqual({ ...letter, deliveries: [delivery] })

    expect(must(await seeLetter(arjun.call, sent.id))).toEqual(sent)
    const received = { ...letter, deliveries: null }
    expect(must(await seeLetter(meera.call, sent.id))).toEqual(received)
    expect(must(await seeLetters(meera.call))).toEqual({ items: [received], next: null })
    expect(must(await seeEnvelopes(meera.call)).items).toEqual([])
    const { items } = await timelineOf(meera.call)
    expect(items).toMatchObject([{ id: sent.id, kind: 'letter', arrivedAt: sentAt, from, circles: [] }])
    expect(items[0]?.letter).toEqual(received)
  })

  it('is on the timelines of those two only, never on that of the circle, and nobody else can open it', async () => {
    const { arjun, meera, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    const { id } = must(await writeTo(arjun.call, circle, meera, MANGOES))
    for (const { call } of [arjun, meera]) expect((await timelineOf(call)).items.map((one) => one.id)).toEqual([id])
    for (const { call } of [arjun, meera, kavya]) expect((await circleTimelineOf(call, circle)).items).toEqual([])
    expect((await timelineOf(kavya.call)).items).toEqual([])
    expect(await has(kavya.call)).toEqual({ letters: [], coming: 0 })
    for (const attempt of [seeLetter, takeBack, removeLetter]) expect(await attempt(kavya.call, id)).toEqual(HIDDEN)
    expect(await has(meera.call)).toEqual({ letters: [MANGOES], coming: 0 })
  })

  it('to everyone is on the timeline of the circle, for those who were in it', async () => {
    const { arjun, meera, circle } = family
    const { id, to, deliveries } = must(await writeToAll(arjun.call, circle, MANGOES))
    expect(to).toBeNull()
    expect(deliveries?.map(({ person }) => person.name)).toEqual(['Meera'])
    for (const { call } of [arjun, meera]) {
      const { items } = await circleTimelineOf(call, circle)
      expect(items).toMatchObject([{ id, kind: 'letter', circles: [{ id: circle.id }] }])
    }
    const late = await relativeIn(world, circle, 'Kavya')
    expect(await seeLetter(late.call, id)).toEqual(HIDDEN)
    expect((await circleTimelineOf(late.call, circle)).items).toEqual([])
  })

  it('goes only to people who share this circle, and says the same about everybody else', async () => {
    const { arjun, meera, circle } = family
    const suresh = await newPerson(world, 'Suresh')
    const others = must(await startAlone(meera.call, 'Cousins'))
    const nobody = { id: crypto.randomUUID() } as typeof suresh
    for (const who of [suresh, nobody, arjun]) {
      expect(await writeTo(arjun.call, circle, who, MANGOES)).toEqual(INVALID)
    }
    expect(await writeTo(arjun.call, others, meera, MANGOES)).toEqual(HIDDEN)
    expect(await writeTo(suresh.call, circle, meera, MANGOES)).toEqual(HIDDEN)
    expect(await writeToAll(arjun.call, must(await startAlone(arjun.call, 'Alone')), MANGOES)).toEqual(INVALID)
    expect((await writeTo(world.browser(), circle, meera, MANGOES)).ok).toBe(false)
    expect(await has(meera.call)).toEqual({ letters: [], coming: 0 })
  })

  it('has to say something, and not too much', async () => {
    const { arjun, meera, circle } = family
    const to = { personId: meera.id }
    for (const text of [null, '  ', 'a'.repeat(5001), 'with a \0']) {
      expect(await sendLetter(arjun.call, circle, { to, text })).toEqual(INVALID)
    }
    expect(must(await sendLetter(arjun.call, circle, { to, text: '  Amma  ' })).text).toBe('Amma')
    must(await sendLetter(arjun.call, circle, { to, text: 'a'.repeat(5000) }))
  })

  it('carries files in the order they were chosen, and only its two people can open them', async () => {
    const { arjun, meera, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    const mediaIds = [await sends(world, arjun.call, jpeg(), JPEG)]
    mediaIds.unshift(await sends(world, arjun.call, jpeg(), { ...JPEG, kind: 'page' }))
    const { id } = must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, mediaIds }))
    const { media, text } = must(await seeLetter(meera.call, id))
    expect(text).toBeNull()
    expect(media.map((one) => [one.id, one.kind])).toEqual([
      [mediaIds[0], 'page'],
      [mediaIds[1], 'picture'],
    ])
    for (const mediaId of mediaIds) {
      expect(await opens(world, meera.call, mediaId)).not.toBeNull()
      expect(await seeMedia(kavya.call, mediaId)).toEqual(HIDDEN)
      expect(await deleteMedia(meera.call, mediaId)).toEqual(HIDDEN)
    }
  })

  it('takes only files that are ready, their own, used nowhere else, and at most ten', async () => {
    const { arjun, meera, circle } = family
    const to = { personId: meera.id }
    const ready = () => sends(world, arjun.call, jpeg(), JPEG)
    const good = await ready()
    const posted = await ready()
    must(await createPost(arjun.call, { mediaIds: [posted] }))
    const lettered = await ready()
    must(await sendLetter(arjun.call, circle, { to, mediaIds: [lettered] }))
    const wrong = {
      'not finished': [good, await uploads(world, arjun.call, jpeg(), JPEG)],
      "Meera's": [good, await sends(world, meera.call, jpeg(), JPEG)],
      'in a post': [good, posted],
      'in a letter': [good, lettered],
      twice: [good, good],
      eleven: Array.from({ length: 11 }, () => crypto.randomUUID()),
    }
    for (const [what, mediaIds] of Object.entries(wrong)) {
      expect(await sendLetter(arjun.call, circle, { to, text: 'Look', mediaIds }), what).toEqual(INVALID)
    }
    expect(await createPost(arjun.call, { mediaIds: [lettered] })).toEqual(INVALID)
    expect(await deleteMedia(arjun.call, lettered)).toEqual({ ok: false, error: 'media_in_use' })
    expect((await has(meera.call)).letters).toEqual([null])
    must(await createPost(arjun.call, { mediaIds: [good] }))
  })

  it('keeps its files however long ago they were sent', async () => {
    const { arjun, meera, circle } = family
    const mediaId = await sends(world, arjun.call, jpeg(), JPEG)
    must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, mediaIds: [mediaId] }))
    await hoursPass(world.db, 24 * 60)
    await world.tick()
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
  })

  it('tells its reader by email, once and without its words', async () => {
    const { arjun, meera, circle } = family
    must(await writeTo(arjun.call, circle, meera, MANGOES))
    await world.settle()
    for (let time = 0; time < 2; time += 1) await world.tick()
    expect(world.email.sent.map(({ to }) => to)).toEqual(['meera@example.com'])
    expect(JSON.stringify(world.email.sent)).not.toContain('mangoes')
  })

  it('is taken back by nobody, because it has landed', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await writeTo(arjun.call, circle, meera, MANGOES))
    expect(await takeBack(arjun.call, id)).toEqual({ ok: false, error: 'letter_landed' })
    expect(await takeBack(meera.call, id)).toEqual(HIDDEN)
  })
})

describe('removing a letter from their own side', () => {
  let world: LetterWorld
  let family: Writers
  let id: string
  let mediaId: string

  beforeEach(async () => {
    world = await letterWorld()
    family = await twoWriters(world)
    const { arjun, meera, circle } = family
    mediaId = await sends(world, arjun.call, jpeg(), JPEG)
    const letter = { to: { personId: meera.id }, text: MANGOES, mediaIds: [mediaId] }
    ;({ id } = must(await sendLetter(arjun.call, circle, letter)))
  })

  it.each(['arjun', 'meera'] as const)('leaves the other side alone when %s does it', async (who) => {
    const [goes, stays] = who === 'arjun' ? [family.arjun, family.meera] : [family.meera, family.arjun]
    must(await removeLetter(goes.call, id))
    await world.settle()
    expect(await seeLetter(goes.call, id)).toEqual(HIDDEN)
    expect(await has(goes.call)).toEqual({ letters: [], coming: 0 })
    expect((await timelineOf(goes.call)).items).toEqual([])
    expect(await seeMedia(family.meera.call, mediaId)).toMatchObject(who === 'meera' ? HIDDEN : { ok: true })
    expect(await removeLetter(goes.call, id)).toEqual(HIDDEN)

    expect((await has(stays.call)).letters).toEqual([MANGOES])
    expect(await opens(world, stays.call, mediaId)).not.toBeNull()
  })

  it('leaves nothing at all once both have', async () => {
    must(await removeLetter(family.meera.call, id))
    must(await removeLetter(family.arjun.call, id))
    await world.settle()
    expect(world.files.stored.size).toBe(0)
    const { rows } = await world.db.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'public'`,
    )
    for (const { name } of rows) {
      const { rows: found } = await world.db.query(`select 1 from "${name}" one where to_jsonb(one)::text like $1`, [
        `%${MANGOES}%`,
      ])
      expect(found, name).toEqual([])
    }
  })
})

describe("a letter to someone who hasn't joined", () => {
  it.each(['a new account', 'an account they already had'])('waits for them, with %s', async (how) => {
    const world = await letterWorld()
    const { arjun, circle, appa } = await withAppa(world)
    const at = world.clock.in({ days: 1 })
    must(await writeTo(arjun, circle, appa, 'Waiting for you'))
    must(await writeTo(arjun, circle, appa, 'Still coming', { at }))

    const email = PAATI_LOGIN.email
    const before = how === 'a new account' ? null : world.browser()
    if (before) must(await before('signUp', { ...PAATI_LOGIN, name: 'Raman', language: 'ta-IN' }))
    must(await arjun('invite', { circleId: circle.id, email, who: { kind: 'already_here', personId: appa.id } }))
    await world.settle()
    const token = /\/join#([\w-]+)/.exec(world.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
    const call = before ?? world.browser()
    if (before) must(await accepts(call, token))
    else must(await joins(call, token, { password: PAATI_LOGIN.password }))

    expect(await has(call)).toEqual({ letters: ['Waiting for you'], coming: 1 })
    world.clock.pass({ days: 1 })
    expect(await has(call)).toEqual({ letters: ['Still coming', 'Waiting for you'], coming: 0 })
    expect((await timelineOf(call)).items).toHaveLength(2)
  })

  it('is not shown to someone else who joins', async () => {
    const world = await letterWorld()
    const { arjun, circle, appa } = await withAppa(world)
    must(await writeTo(arjun, circle, appa, 'Only for you'))
    const paati = world.browser()
    must(await joins(paati, await arjunInvitesPaati(world, { arjun, circle }), { password: PAATI_LOGIN.password }))
    expect(await has(paati)).toEqual({ letters: [], coming: 0 })
  })
})
