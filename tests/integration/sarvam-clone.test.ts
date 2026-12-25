import type { Language } from '@anvaya/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'
import { VOICES } from '../support/made/voices'
import { aYes, inNoTime, productIn } from '../support/products'
import { createStandInProducts, field, filesIn, wordsSent } from '../support/sarvam-products'

const LINE = 'ராமர் காட்டுக்குப் போனார்.'
const MOST = 1000
const SAMPLE = soundOf('audio/wav')
let yes: unknown

beforeAll(async () => {
  yes = await aYes().catch(() => null)
})

function soundOf(type: string): ArrayBuffer {
  return (VOICES[type]?.() ?? new Uint8Array()).buffer
}

interface Asked {
  sample?: ArrayBuffer
  text?: string
  language?: Language
  consent?: unknown
}

function readIn(ai: Parameters<typeof productIn>[0], asked: Asked = {}) {
  const port = productIn(ai, 'cloneVoice')
  return inNoTime(() => port.readAloud({ sample: SAMPLE, text: LINE, language: 'ta-IN', consent: yes, ...asked }))
}

describe("reading a story in someone's voice", () => {
  it('sends the sample with the line, and keeps no voice at Sarvam', async () => {
    const sarvam = createStandInProducts()
    const { value } = await readIn(sarvam.ai)
    expect(value?.contentType).toBe('audio/mpeg')
    expect(new TextDecoder().decode(value?.audio)).toBe('ID3 some sound')

    expect(sarvam.sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'POST https://api.sarvam.ai/voices/clone',
    ])
    const [asked] = sarvam.sent
    if (!asked) throw new Error('Nothing was sent')
    expect(asked.limited).toBe(true)
    expect(field(asked, 'text')).toBe(LINE)
    // Left out, Sarvam guesses the language.
    expect(field(asked, 'language_code')).toBe('ta-IN')
    expect(field(asked, 'output_audio_codec')).toBe('mp3')
    expect(field(asked, 'voice_id')).toBeUndefined()
    const [sample] = filesIn(asked)
    expect(field(asked, 'ref_audio')).toBe(sample)
    expect(sample?.type).toBe('audio/wav')
    expect(await sample?.arrayBuffer()).toEqual(SAMPLE)
  })

  it('says nothing about whose voice it is', async () => {
    const sarvam = createStandInProducts()
    await readIn(sarvam.ai)
    expect(sarvam.sent.map(wordsSent).join()).not.toMatch(/Kamala|[0-9a-f]{8}-[0-9a-f]{4}|consent/iu)
  })

  it('sends the sample again for the next line', async () => {
    const sarvam = createStandInProducts()
    await readIn(sarvam.ai)
    await readIn(sarvam.ai, { text: 'சீதையும் போனாள்.' })
    expect(sarvam.sent.map(filesIn).map(([sample]) => sample?.size)).toEqual([SAMPLE.byteLength, SAMPLE.byteLength])
  })

  it.each<[string, Asked]>([
    ['a language it cannot speak', { language: 'ur-IN' }],
    ['more words than it takes at once', { text: 'அ'.repeat(MOST + 1) }],
    ['no words', { text: ' ' }],
    ['a sample that is not a recording', { sample: new TextEncoder().encode('Kamala').buffer }],
    // Phones record these two, and Sarvam doesn't list them. The sample must be recorded as WAV.
    ['a WebM sample', { sample: soundOf('audio/webm') }],
    ['an MP4 sample', { sample: soundOf('audio/mp4') }],
  ])('sends nothing with %s', async (_what, asked) => {
    const sarvam = createStandInProducts()
    const { error } = await readIn(sarvam.ai, asked)
    expect(error).toMatchObject({ failure: { charged: false, next: 'give_up' } })
    expect(sarvam.sent).toEqual([])
  })

  it.each([
    ['no sound', {}],
    ['empty sound', { audio_b64: '', audio: '' }],
    ['null', null],
  ])('never passes off %s as a story', async (_what, answer) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('clone', () => Response.json(answer))
    expect((await readIn(sarvam.ai)).error).toMatchObject({ name: 'UnusableAnswer' })
  })
})

describe('without proof of a yes', () => {
  const forged: [string, () => unknown][] = [
    ['nothing', () => undefined],
    ['null', () => null],
    ['true', () => true],
    ['an empty object', () => ({})],
    ['something that looks like a yes', () => ({ personId: 'paati', kind: 'voice_cloning', granted: true })],
    ['a copy of a real yes', () => ({ ...(yes as object) })],
    [
      'something made to resemble a real yes',
      () => Object.create(Object.getPrototypeOf(Object(yes)) as object) as unknown,
    ],
  ]

  it.each(forged)('sends nothing for %s', async (_what, consent) => {
    const sarvam = createStandInProducts()
    const { error } = await readIn(sarvam.ai, { consent: consent() })
    expect(error).toBeInstanceOf(Error)
    expect(sarvam.sent).toEqual([])
  })

  it.each(forged)('refuses %s while rehearsing too, so the mistake shows before it is live', async (_what, consent) => {
    const { error } = await readIn(chooseAi({}), { consent: consent() })
    expect(error).toBeInstanceOf(Error)
  })
})
