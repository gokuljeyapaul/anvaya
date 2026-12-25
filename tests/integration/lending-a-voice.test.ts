import type { Circle } from '@anvaya/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { leaveCircle, removeMember, startAlone, updateProfile } from '../support/circles'
import { sendLetter } from '../support/letters'
import { deleteMedia, seeMedia, sends, startMedia } from '../support/media'
import { wav } from '../support/made/wav'
import { VOICES } from '../support/made/voices'
import { appaIn, appaJoins, ask, must, QUESTION } from '../support/people'
import {
  askFor,
  kamalaReads,
  lends,
  lendVoice,
  PROMISES,
  readingsIn,
  readingWorld,
  recordsASample,
  SAMPLE,
  seeVoice,
  seeVoices,
  statusOf,
  takeVoiceBack,
} from '../support/readings'
import type { ReadingWorld } from '../support/readings'
import { createPost } from '../support/timelines'
import { atHome } from '../support/home'

const REFUSED = { ok: false, error: 'invalid_request' }
const HIDDEN = { ok: false, error: 'not_found' }
let family: ReadingWorld

beforeEach(async () => {
  family = await readingWorld()
})
const lent = async (call: Call) => must(await seeVoice(call)).voice
const voicesIn = async (call: Call, circle: Pick<Circle, 'id'>) => must(await seeVoices(call, circle)).items

/** One more circle with both of them in it. */
async function cousins(): Promise<Circle> {
  const { world, arjun, kamala } = family
  const circle = must(await startAlone(arjun, 'Cousins'))
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    kamala.id,
  ])
  return circle
}

describe('the sample', () => {
  it('is a WAV that Sarvam can use, of a few seconds and at most 15', async () => {
    const { world, kamala } = family
    for (const [seconds, status] of [
      [1, 'refused'],
      [5, 'ready'],
      [15, 'ready'],
      [16, 'refused'],
    ] as const) {
      expect(await statusOf(kamala.call, await recordsASample(world, kamala.call, wav(seconds))), String(seconds)).toBe(
        status,
      )
    }
    const webm = VOICES['audio/webm']?.() ?? wav(5)
    expect(await statusOf(kamala.call, await recordsASample(world, kamala.call, webm))).toBe('refused')
    const promise = (contentType: string, bytes: number) =>
      startMedia(kamala.call, { kind: 'voice_sample', contentType, bytes })
    // Phones record these two, and Sarvam takes neither.
    for (const type of ['audio/webm', 'audio/mp4']) {
      expect(await promise(type, 1000)).toEqual({ ok: false, error: 'file_type_refused' })
    }
    // 15 seconds as big as any phone makes them, and nothing near a whole evening.
    must(await promise('audio/wav', 4_400_000))
    expect(await promise('audio/wav', 20_000_000)).toEqual({ ok: false, error: 'file_too_big' })
  })

  it('can be heard by nobody but its owner, before and after it is lent', async () => {
    const { world, arjun, circle, kamala } = family
    const sampleId = await recordsASample(world, kamala.call)
    for (const lentNow of [false, true]) {
      if (lentNow) must(await lendVoice(kamala.call, sampleId, [circle]))
      expect(must(await seeMedia(kamala.call, sampleId)).url).not.toBeNull()
      expect(await seeMedia(arjun, sampleId)).toEqual(HIDDEN)
      expect(await deleteMedia(arjun, sampleId)).toEqual(HIDDEN)
    }
    const seen = [
      await arjun('seeCircle', { circleId: circle.id }),
      await atHome(arjun),
      await seeVoices(arjun, circle),
    ]
    expect(JSON.stringify(seen)).not.toContain(sampleId)
  })

  it('can be used for nothing else, and nothing else can be used as one', async () => {
    const { world, arjun, circle, kamala } = family
    const sampleId = await recordsASample(world, kamala.call)
    expect(await createPost(kamala.call, { mediaIds: [sampleId], circleIds: [circle.id] })).toEqual(REFUSED)
    expect(await sendLetter(kamala.call, circle, { to: 'everyone', mediaIds: [sampleId] })).toEqual(REFUSED)
    const profile = { name: 'Kamala', language: 'en-IN', city: null, timeZone: null, pictureId: sampleId }
    expect(await updateProfile(kamala.call, profile)).toEqual(REFUSED)
    const said = { kind: 'audio', audioId: sampleId } as never
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: said, withoutJoining: false }
    expect(await ask(kamala.call, question)).toEqual(REFUSED)

    const ordinary = await sends(world, kamala.call, SAMPLE, { kind: 'voice', contentType: 'audio/wav' })
    const inALetter = await sends(world, kamala.call, SAMPLE, { kind: 'voice', contentType: 'audio/wav' })
    must(await sendLetter(kamala.call, circle, { to: 'everyone', mediaIds: [inALetter] }))
    const arjuns = await recordsASample(world, arjun)
    const refused = await recordsASample(world, kamala.call, wav(40))
    for (const mediaId of [ordinary, inALetter, arjuns, refused, crypto.randomUUID()]) {
      expect(await lendVoice(kamala.call, mediaId, [circle])).toEqual(REFUSED)
    }
    expect(await lent(kamala.call)).toBeNull()
    must(await lendVoice(kamala.call, sampleId, [circle]))
  })

  it('takes nothing hidden along to Sarvam: a WAV may carry words beside its sound', async () => {
    const { world, voices, arjun, circle, kamala } = family
    const sampleId = await recordsASample(world, kamala.call, wav(10, 'Kamala, 12 Temple Street'))
    must(await lendVoice(kamala.call, sampleId, [circle]))
    must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    expect(voices.samples).toHaveLength(1)
    const sample = Buffer.from(voices.samples[0] ?? [])
    expect(sample.includes('Temple Street')).toBe(false)
    expect(sample.includes(Buffer.from(SAMPLE.subarray(-1000)))).toBe(true)
  })

  it('cannot be deleted by itself while it is lent, and is replaced as a whole by a new one', async () => {
    const { world, arjun, circle, kamala, sampleId } = await kamalaReads()
    expect(await deleteMedia(kamala.call, sampleId)).toEqual({ ok: false, error: 'media_in_use' })
    const better = await lends(world, kamala.call, [circle])
    await world.settle()
    expect((await lent(kamala.call))?.mediaId).toBe(better)
    expect(await seeMedia(kamala.call, sampleId)).toEqual(HIDDEN)
    // What the old one made is gone with it.
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(world.files.stored.size).toBe(1)
  })
})

describe('saying yes', () => {
  it('needs every promise, exactly as it was put to them', async () => {
    const { world, circle, kamala } = family
    const sampleId = await recordsASample(world, kamala.call)
    const less = PROMISES.map((_, i) => PROMISES.toSpliced(i, 1))
    for (const understood of [...less, [], undefined, null, true, [...PROMISES, 'and_anything_else']]) {
      expect(await lendVoice(kamala.call, sampleId, [circle], understood ?? { nothing: understood })).toEqual(REFUSED)
    }
    expect(await lent(kamala.call)).toBeNull()
    const before = Date.now()
    must(await lendVoice(kamala.call, sampleId, [circle]))
    const voice = await lent(kamala.call)
    expect(voice).toMatchObject({ mediaId: sampleId, circles: [{ id: circle.id, name: circle.name }] })
    expect(Date.parse(voice?.agreedAt ?? '')).toBeGreaterThan(before - 60_000)
  })

  it('cannot be done in passing, without a sample and a circle', async () => {
    const { circle, kamala } = family
    const inPassing = kamala.call as unknown as (name: string, input: object) => Promise<unknown>
    expect(await inPassing('setConsent', { kind: 'voice_cloning', granted: true })).toEqual(REFUSED)
    expect(await voicesIn(kamala.call, circle)).toEqual([])
  })

  it('names the circles, and only those they are in', async () => {
    const { world, arjun, circle, kamala } = family
    const other = await cousins()
    const notHers = must(await startAlone(arjun, 'Only Arjun'))
    const sampleId = await recordsASample(world, kamala.call)
    for (const circles of [[], [notHers], [circle, notHers], [{ id: crypto.randomUUID() }]] as Circle[][]) {
      expect(await lendVoice(kamala.call, sampleId, circles)).toEqual(REFUSED)
    }
    must(await lendVoice(kamala.call, sampleId, [circle]))
    expect(await voicesIn(arjun, circle)).toEqual([{ personId: kamala.id, name: 'Kamala' }])
    expect(await voicesIn(arjun, other)).toEqual([])
    expect(must(await askFor(arjun, other, { voiceOf: kamala.id })).voice).toEqual({ kind: 'standard' })
    expect(await seeVoices(kamala.call, notHers)).toEqual(HIDDEN)
  })

  it('can be changed to other circles, and what was read in the ones left out goes', async () => {
    const { world, arjun, circle, kamala } = family
    const other = await cousins()
    const sampleId = await lends(world, kamala.call, [circle, other])
    for (const one of [circle, other]) must(await askFor(arjun, one, { voiceOf: kamala.id }))
    await world.settle()
    must(await lendVoice(kamala.call, sampleId, [other]))
    await world.settle()
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(await readingsIn(arjun, other)).toHaveLength(1)
    expect(world.files.stored.size).toBe(2)
    expect(must(await askFor(arjun, circle, { voiceOf: kamala.id })).voice.kind).toBe('standard')
  })
})

describe('someone with no sign-in of their own, as every child will be', () => {
  it('never has their voice copied, whatever the database says', async () => {
    const { world, voices, arjun, circle } = family
    const appa = appaIn(circle)
    await world.db.query(`insert into consent (person_id, kind, granted) values ($1, 'voice_cloning', true)`, [appa])
    expect(await voicesIn(arjun, circle)).toEqual([])
    expect(must(await askFor(arjun, circle, { voiceOf: appa })).voice).toEqual({ kind: 'standard' })
    await world.settle()
    expect(voices.spoken.map(({ sample }) => sample)).toEqual([null])
  })

  it('cannot lend it from a private link, and joining lends nothing', async () => {
    const { world, arjun, circle } = family
    const appa = appaIn(circle)
    const question = { circleId: circle.id, tellerId: appa, question: QUESTION, withoutJoining: true }
    const asked = { arjun, circle, ...must(await ask(arjun, question)) }
    await world.db.query(`insert into consent (person_id, kind, granted) values ($1, 'voice_cloning', true)`, [appa])
    const link = world.browser(asked.linkUrl)
    expect((await lendVoice(link, crypto.randomUUID(), [circle])).ok).toBe(false)
    expect((await seeVoice(link)).ok).toBe(false)
    expect(await lent(await appaJoins(world, asked))).toBeNull()
    expect(await voicesIn(arjun, circle)).toEqual([])
    expect(must(await askFor(arjun, circle, { voiceOf: appa })).voice).toEqual({ kind: 'standard' })
  })
})

describe('leaving a circle', () => {
  it.each(['leaves', 'is taken out'] as const)('ends it there when she %s, for good', async (how) => {
    const { world, arjun, circle, kamala } = family
    const other = await cousins()
    await lends(world, kamala.call, [circle, other])
    for (const one of [circle, other]) must(await askFor(arjun, one, { voiceOf: kamala.id }))
    await world.settle()
    must<unknown>(
      how === 'leaves' ? await leaveCircle(kamala.call, circle) : await removeMember(arjun, circle, kamala.id),
    )
    await world.settle()
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(await readingsIn(arjun, other)).toHaveLength(1)
    expect((await lent(kamala.call))?.circles.map(({ id }) => id)).toEqual([other.id])

    await world.db.query('update circle_member set removed_at = null where person_id = $1', [kamala.id])
    expect(await voicesIn(arjun, circle)).toEqual([])
    expect(world.problems).toEqual([])
  })

  it('that was the last one she chose takes the sample too, because nobody may use it any more', async () => {
    const { world, arjun, circle, kamala } = await kamalaReads()
    must(await leaveCircle(kamala.call, circle))
    await world.settle()
    expect(await lent(kamala.call)).toBeNull()
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(world.files.stored.size).toBe(0)
  })
})

it('a no can be said twice, or by someone who never said yes, and a new yes needs a new sample', async () => {
  const { world, arjun, circle, kamala, sampleId } = await kamalaReads()
  must(await takeVoiceBack(arjun))
  must(await takeVoiceBack(kamala.call))
  must(await takeVoiceBack(kamala.call))
  await world.settle()
  expect(await lendVoice(kamala.call, sampleId, [circle])).toEqual(REFUSED)
  await lends(world, kamala.call, [circle])
  expect(await voicesIn(arjun, circle)).toHaveLength(1)
  expect(await readingsIn(arjun, circle)).toEqual([])
})
