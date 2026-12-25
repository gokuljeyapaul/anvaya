import { createHash } from 'node:crypto'
import type { Circle } from '@anvaya/shared'
import { expect } from 'vitest'
import { isVoiceConsent } from '../../api/src/core/consent'
import type { Call } from '../../web/src/api/client'
import { relativeIn, send } from './circles'
import type { Someone } from './circles'
import { finishMedia, seeMedia, startMedia } from './media'
import type { Bytes } from './made/bytes'
import { wav } from './made/wav'
import { arjunStartsACircle, must } from './people'
import { createWorld } from './world'
import type { World, WorldOptions } from './world'
import type { List } from './home'

type Home = Pick<Circle, 'id'>

/** What somebody is told before they lend their voice. They say yes to each of these, and to nothing less. */
export const PROMISES = [
  'this_is_my_own_voice',
  'i_am_an_adult',
  'reads_our_tales_and_my_stories',
  'only_in_the_circles_i_chose',
  'sample_goes_to_sarvam_each_time',
  'always_labelled_as_a_copy',
  'a_no_deletes_everything',
]

export interface Lent {
  mediaId: string
  circles: { id: string; name: string }[]
  agreedAt: string
}
export type What = { kind: 'tale'; taleId: string } | { kind: 'story'; turnId: string }
export interface Reading {
  id: string
  circleId: string
  what: What & { title?: string }
  language: string
  voice: { kind: 'standard' } | { kind: 'copied'; person: { personId: string; name: string } }
  /** Never anything else, so no screen can forget to say it. */
  madeByAi: true
  /** Null once they have closed their account. */
  askedBy: { personId: string; name: string } | null
  status: 'waiting' | 'ready' | 'failed' | 'daily_limit'
  url: string | null
  expiresAt: string | null
}
export interface AskedFor {
  what?: unknown
  language?: string
  /** Whose voice. Null for the standard one. */
  voiceOf?: string | null
}

export const seeVoice = (call: Call) => send<{ voice: Lent | null }>(call, 'seeVoice', {})
export const takeVoiceBack = (call: Call) => send<object>(call, 'takeVoiceBack', {})
export const lendVoice = (call: Call, mediaId: string, circles: Home[], understood: unknown = PROMISES) =>
  send<{ voice: Lent }>(call, 'lendVoice', { mediaId, circleIds: circles.map(({ id }) => id), understood })
/** Whose voice may be asked for in this circle. */
export const seeVoices = (call: Call, { id }: Home) =>
  send<List<{ personId: string; name: string }>>(call, 'seeVoices', { circleId: id })
export const seeTales = (call: Call) =>
  send<List<{ id: string; languages: { language: string; title: string }[] }>>(call, 'seeTales', {})
export const askFor = (call: Call, { id }: Home, { what = SHORT, language = 'en-IN', voiceOf = null }: AskedFor = {}) =>
  send<Reading>(call, 'askForReading', { circleId: id, what, language, voiceOf })
export const seeReading = (call: Call, readingId: string) => send<Reading>(call, 'seeReading', { readingId })
export const deleteReading = (call: Call, readingId: string) => send<object>(call, 'deleteReading', { readingId })
export const seeReadings = (call: Call, { id }: Home, paging: { before?: string; limit?: number } = {}) =>
  send<{ items: Reading[]; next: string | null }>(call, 'seeReadings', { circleId: id, ...paging })
export const readingsIn = async (call: Call, circle: Home) => must(await seeReadings(call, circle)).items

export const SHORT = { kind: 'tale', taleId: 'the-squirrel' } as const
export const LONG = { kind: 'tale', taleId: 'the-bridge' } as const
export const SQUIRREL = 'A small squirrel rolled in the sand. Then it ran to the sea and shook itself dry.'
export const BRIDGE = Array.from(
  { length: 60 },
  (_, i) => `The monkeys carried stone number ${String(i + 1)} down to the shore.`,
).join(' ')

/** Our own words, for tests. The real shelf is tested on its own. */
export const TALES = [
  {
    id: SHORT.taleId,
    texts: {
      'en-IN': { title: 'The squirrel', text: SQUIRREL },
      'ta-IN': { title: 'அணில்', text: 'ஒரு சின்ன அணில் மணலில் உருண்டது.' },
    },
  },
  { id: LONG.taleId, texts: { 'en-IN': { title: 'The bridge', text: BRIDGE } } },
]

interface Spoken {
  text: string
  language: string
  /** Which sample was sent along, as a fingerprint. Null in the standard voice. */
  sample: string | null
}
export interface Voices {
  spoken: Spoken[]
  /** The samples themselves, in the same order. */
  samples: Bytes[]
  /** Runs while a voice is reading, and may fail. */
  whileReading: (text: string) => Promise<void> | void
}

/** Listens to every paid reading, and checks each copied one for its proof of a yes. Each piece sounds like its words. */
export function listenTo(ai: World['ai']): Voices {
  const voices: Voices = { spoken: [], samples: [], whileReading: () => undefined }
  const readAs = async (name: string, spoken: Spoken) => {
    ai.calls.push(name)
    voices.spoken.push(spoken)
    await voices.whileReading(spoken.text)
    return { audio: new TextEncoder().encode(soundOf(spoken)).buffer, contentType: 'audio/mpeg' }
  }
  ai.voice.readAloud = ({ text, language }) => readAs('read_aloud', { text, language, sample: null })
  ai.cloneVoice.readAloud = ({ text, language, sample, consent }) => {
    expect(isVoiceConsent(consent), 'proof of a yes').toBe(true)
    voices.samples.push(new Uint8Array(sample))
    return readAs('clone_voice', { text, language, sample: fingerprint(new Uint8Array(sample)) })
  }
  return voices
}
const soundOf = ({ text, sample }: Spoken) => `${sample ? 'copied' : 'standard'}(${text})`

export const SAMPLE = wav(10)
const fingerprint = (file: Bytes) => createHash('sha256').update(file).digest('hex')
export const HER_SAMPLE = fingerprint(SAMPLE)

/** Records a sample for this purpose, and waits until it has been looked at. */
export async function recordsASample(world: World, call: Call, file = SAMPLE, kind = 'voice_sample'): Promise<string> {
  const { mediaId, uploadUrl } = must(await startMedia(call, { kind, contentType: 'audio/wav', bytes: file.length }))
  world.upload(uploadUrl, file)
  must(await finishMedia(call, mediaId))
  await world.settle()
  return mediaId
}
export const statusOf = async (call: Call, mediaId: string) => must(await seeMedia(call, mediaId)).status

export async function lends(world: World, call: Call, circles: Home[]): Promise<string> {
  const mediaId = await recordsASample(world, call)
  must(await lendVoice(call, mediaId, circles))
  return mediaId
}

/** What somebody hears, or null when there is nothing to play. */
export async function hears(world: World, call: Call, readingId: string): Promise<string | null> {
  const { url } = must(await seeReading(call, readingId))
  const file = url === null ? null : await world.files.open(url)
  return file && new TextDecoder().decode(file.bytes)
}

export interface ReadingWorld {
  world: World
  voices: Voices
  arjun: Call
  circle: Circle
  /** Has an account of her own, in the same circle. */
  kamala: Someone
}

export async function readingWorld(options: WorldOptions = {}): Promise<ReadingWorld> {
  const world = await createWorld({ tales: TALES, ...options })
  const voices = listenTo(world.ai)
  const { arjun, circle } = await arjunStartsACircle(world)
  const kamala = await relativeIn(world, circle, 'Kamala')
  return { world, voices, arjun, circle, kamala }
}

/** Kamala has lent her voice, and the short tale has been read in it. */
export async function kamalaReads(options: WorldOptions = {}) {
  const all = await readingWorld(options)
  const { world, arjun, circle, kamala } = all
  const sampleId = await lends(world, kamala.call, [circle])
  const { id: readingId } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
  await world.settle()
  return { ...all, sampleId, readingId }
}
