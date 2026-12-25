import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AudioContentType } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { join, number, readText } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { HIDDEN, hiddenIn } from '../support/made/hidden'
import { mp4 } from '../support/made/mp4'
import { oggPage, soundIn, SOUND_TYPES, SPOKEN } from '../support/made/sound'
import { withABoxOfItsOwn } from '../support/made/tricks'
import { VOICES } from '../support/made/voices'
import { webm } from '../support/made/webm'
import { opens, seeMedia, sends } from '../support/media'
import { appaIn, arjunAsksAppa, ask, must, storyIn } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const THEORA = join(oggPage([join([0x80], 'theora', [3, 2, 1], new Uint8Array(32))], { kind: 2 }))

/** SPEC 12.3, for sound: a voice says only what was said. */
describe('a voice', () => {
  let world: World
  let arjun: Call
  beforeEach(async () => {
    world = await createWorld()
    arjun = (await newPerson(world, 'Arjun')).call
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it.each(SOUND_TYPES)('keeps every bit of its sound, and nothing about who, where or on what: %s', async (type) => {
    const voice = SPOKEN[type]({})
    expect(hiddenIn(voice).length, 'hidden in it before').toBeGreaterThan(0)
    const opened = await opens(world, arjun, await sends(world, arjun, voice, { kind: 'voice', contentType: type }))
    if (!opened) throw new Error('It was refused')
    expect(hiddenIn(opened.bytes)).toEqual([])
    expect(soundIn(type, opened.bytes)).toBe(soundIn(type, voice))
    expect(opened.contentType).toBe(type)
  })

  // Everywhere else, what we don't know is hidden.
  it('keeps nothing that we do not know in the description of its sound', async () => {
    const kind = { kind: 'voice', contentType: 'audio/mp4' }
    const opened = await opens(world, arjun, await sends(world, arjun, withABoxOfItsOwn(HIDDEN.place), kind))
    expect(readText(opened?.bytes ?? new Uint8Array())).toContain('mp4a')
    expect(hiddenIn(opened?.bytes ?? new Uint8Array())).toEqual([])
  })

  // What a decoder needs to begin. Anything may be written behind it.
  it('keeps no more than Opus needs to begin', async () => {
    const kind = { kind: 'voice', contentType: 'audio/webm' }
    const opened = await opens(world, arjun, await sends(world, arjun, SPOKEN['audio/webm']({}), kind))
    const all = readText(opened?.bytes ?? new Uint8Array())
    const at = all.indexOf('OpusHead')
    expect(at).toBeGreaterThan(0)
    // Eleven bytes say everything about one or two channels, and the size just before says there is nothing behind them.
    expect((all.codePointAt(at - 1) ?? 0) & 0x7f).toBe('OpusHead'.length + 11)
  })

  const FILMS: [string, Bytes, AudioContentType][] = [
    ['WebM', webm({ live: true }), 'audio/webm'],
    ['MP4', mp4({ brand: 'M4A ' }), 'audio/mp4'],
    ['Ogg', join(THEORA, VOICES['audio/ogg']?.() ?? []), 'audio/ogg'],
  ]
  it.each(FILMS)('is refused when there is a picture in it: %s', async (_what, film, contentType) => {
    const mediaId = await sends(world, arjun, film, { kind: 'voice', contentType })
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'refused', url: null })
    expect([...world.files.stored]).toEqual([])
  })

  it.each(FILMS)('is refused at once in an answer, while it can still be said again: %s', async (_what, film, type) => {
    const { linkUrl } = await arjunAsksAppa(await freshWorld())
    const appa = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType: type, bytes: film.length }))
    world.upload(uploadUrl, film)
    expect(await appa('answer', { audioId, aiAllowed: true })).toEqual({ ok: false, error: 'file_type_refused' })
  })

  async function freshWorld(): Promise<World> {
    world = await createWorld()
    return world
  }

  it.each(SOUND_TYPES)('that answers a question plays without what was hidden in it: %s', async (contentType) => {
    const asked = await arjunAsksAppa(await freshWorld())
    const appa = world.browser(asked.linkUrl)
    const voice = SPOKEN[contentType]({})
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType, bytes: voice.length }))
    world.upload(uploadUrl, voice)
    must(await appa('answer', { audioId, aiAllowed: true }))
    await world.settle()
    const { url } = must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
    expect(hiddenIn((await world.files.open(url))?.bytes ?? voice)).toEqual([])
    // What left for AI was clean as well.
    expect(world.ai.calls).toContain('transcribe')
  })

  it.each([
    ['an Ogg that stops inside a page', SPOKEN['audio/ogg']({}).slice(0, -1), 'audio/ogg'],
    [
      'an MP3 with a list of titles longer than itself',
      join('ID3', [4, 0, 0, 127, 127, 127, 127], new Uint8Array(200)),
      'audio/mpeg',
    ],
    ['an MP3 without any sound', join('ID3', [4, 0, 0, 0, 0, 0, 100], new Uint8Array(100)), 'audio/mpeg'],
    [
      'a WAV without any sound',
      join('RIFF', number(28, 4, true), 'WAVEfmt ', number(16, 4, true), new Uint8Array(16)),
      'audio/wav',
    ],
  ])('is refused when it cannot be cleaned: %s', async (_what, file, contentType) => {
    const mediaId = await sends(world, arjun, file, { kind: 'voice', contentType })
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'refused', url: null })
    expect([...world.files.stored]).toEqual([])
  })
})

it('a question is refused at once as well, when it is a film', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunAsksAppa(world)
  const film = webm({ live: true })
  const { audioId, uploadUrl } = must(await arjun('startUpload', { contentType: 'audio/webm', bytes: film.length }))
  world.upload(uploadUrl, film)
  const question = { kind: 'audio', audioId } as const
  const asked = await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: false })
  expect(asked).toEqual({ ok: false, error: 'file_type_refused' })
})
