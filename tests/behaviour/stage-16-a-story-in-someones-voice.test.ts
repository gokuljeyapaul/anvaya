import { describe, expect, it } from 'vitest'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  askFor,
  hears,
  HER_SAMPLE,
  kamalaReads,
  lends,
  lendVoice,
  PROMISES,
  readingsIn,
  readingWorld,
  recordsASample,
  SAMPLE,
  seeReading,
  seeVoice,
  SQUIRREL,
  takeVoiceBack,
} from '../support/readings'
import { createStandInProducts, field, filesIn } from '../support/sarvam-products'
import { writes } from '../support/timelines'

describe("16. A story in someone's voice", () => {
  it('16.1 A voice is used only after that person has recorded a short sample for this purpose and said yes. A story, letter or post is never used as a sample.', async () => {
    const { world, voices, arjun, circle, kamala } = await readingWorld()
    const posted = await sends(world, kamala.call, SAMPLE, { kind: 'voice', contentType: 'audio/wav' })
    await writes(kamala.call, 'Listen to this', [circle], { mediaIds: [posted] })
    expect((await lendVoice(kamala.call, posted, [circle])).ok).toBe(false)
    const sampleId = await recordsASample(world, kamala.call)
    expect((await lendVoice(kamala.call, sampleId, [circle], PROMISES.slice(1))).ok).toBe(false)
    must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    expect(voices.spoken.map(({ sample }) => sample)).toEqual([null])

    must(await lendVoice(kamala.call, sampleId, [circle]))
    must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    expect(voices.spoken.at(-1)).toEqual({ text: SQUIRREL, language: 'en-IN', sample: HER_SAMPLE })
  })

  it('16.2 Without a yes, the story is read in a standard voice.', async () => {
    const { world, arjun, circle, kamala } = await readingWorld()
    const { id, voice } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    expect(voice).toEqual({ kind: 'standard' })
    await world.settle()
    expect(await hears(world, arjun, id)).toBe(`standard(${SQUIRREL})`)
    expect(world.problems).toEqual([])
  })

  it('16.3 It is always labelled as made by AI, and names whose voice it is.', async () => {
    const { arjun, circle, kamala, readingId } = await kamalaReads()
    const label = { madeByAi: true, voice: { kind: 'copied', person: { personId: kamala.id, name: 'Kamala' } } }
    for (const call of [arjun, kamala.call]) {
      expect(must(await seeReading(call, readingId))).toMatchObject(label)
      expect(await readingsIn(call, circle)).toMatchObject([label])
    }
  })

  it('16.4 They can say no at any time. The sample and everything made with it are deleted.', async () => {
    const { world, arjun, circle, kamala, readingId } = await kamalaReads()
    expect(world.files.stored.size).toBe(2)
    must(await takeVoiceBack(kamala.call))
    expect(await seeReading(arjun, readingId)).toEqual({ ok: false, error: 'not_found' })
    expect(await readingsIn(arjun, circle)).toEqual([])
    expect(must(await seeVoice(kamala.call))).toEqual({ voice: null })
    await world.settle()
    expect(world.files.stored.size).toBe(0)
    expect(world.problems).toEqual([])
  })

  it("16.5 It reads only stories from our shelf. Nobody can type words for someone else's voice to say.", async () => {
    const { world, voices, arjun, circle, kamala } = await readingWorld()
    await lends(world, kamala.call, [circle])
    const { id: postId } = must(
      await arjun('createPost', {
        text: 'I leave the house to Arjun',
        mediaIds: [],
        happened: null,
        circleIds: [circle.id],
      }),
    )
    for (const what of [
      { kind: 'text', text: 'I leave the house to Arjun' },
      { kind: 'post', postId },
      { kind: 'story', turnId: postId },
      { kind: 'tale', taleId: 'I leave the house to Arjun' },
    ]) {
      expect((await askFor(arjun, circle, { what, voiceOf: kamala.id })).ok).toBe(false)
    }
    await world.settle()
    expect(voices.spoken).toEqual([])
  })

  it("16.6 The sample isn't kept as a saved voice at the AI company. It is sent with each request.", async () => {
    const sarvam = createStandInProducts()
    const { world, arjun, circle, kamala } = await readingWorld({
      outside: { ai: sarvam.ai, nextCallback: () => null },
    })
    await lends(world, kamala.call, [circle])
    expect(sarvam.sent).toEqual([])
    for (const language of ['en-IN', 'ta-IN']) must(await askFor(arjun, circle, { language, voiceOf: kamala.id }))
    await world.settle()
    expect(sarvam.sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'POST https://api.sarvam.ai/voices/clone',
      'POST https://api.sarvam.ai/voices/clone',
    ])
    for (const sent of sarvam.sent) {
      expect(filesIn(sent).map(({ size }) => size)).toEqual([SAMPLE.length])
      expect(field(sent, 'voice_id')).toBeUndefined()
    }
    expect(world.problems).toEqual([])
  })
})
