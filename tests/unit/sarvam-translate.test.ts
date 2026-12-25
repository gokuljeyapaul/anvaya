import type { Language } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { inNoTime, productIn } from '../support/products'
import { createStandInProducts, LETTER } from '../support/sarvam-products'

type StandIn = ReturnType<typeof createStandInProducts>
const MOST = 2000

function translate({ ai }: StandIn, text = LETTER, from: Language = 'en-IN', to: Language = 'ta-IN') {
  const port = productIn(ai, 'translation')
  return inNoTime(() => port.translate({ text, from, to }))
}

const asked = ({ sent }: StandIn) => sent.map(({ json }) => String(json.input))
const words = (text: string) => text.split(/\s+/u).filter(Boolean)

/** A letter of many short paragraphs, every sentence different. */
const LONG = Array.from({ length: 30 }, (_, i) =>
  Array.from({ length: 4 }, (_unused, j) => `On day ${String(i * 4 + j)} the mangoes were sweet, dear Meera.`).join(
    ' ',
  ),
).join('\n\n')

describe('asking Sarvam Translate', () => {
  it('sends the letter as it is, and says from and to which language', async () => {
    const sarvam = createStandInProducts()
    expect(await translate(sarvam)).toEqual({ value: `[ta-IN] ${LETTER}` })
    expect(sarvam.sent.map(({ url }) => url)).toEqual(['https://api.sarvam.ai/translate'])
    expect(sarvam.sent[0]?.json).toMatchObject({
      input: LETTER,
      source_language_code: 'en-IN',
      target_language_code: 'ta-IN',
      model: 'sarvam-translate:v1',
    })
    expect(sarvam.sent[0]?.limited).toBe(true)
    // We never know this, and must not guess it from a name.
    expect(sarvam.sent[0]?.json).not.toHaveProperty('speaker_gender')
  })

  it.each<[Language, Language]>([
    ['od-IN', 'ur-IN'],
    ['sat-IN', 'mni-IN'],
    ['brx-IN', 'en-IN'],
  ])('covers every pair, such as %s to %s', async (from, to) => {
    const sarvam = createStandInProducts()
    await translate(sarvam, LETTER, from, to)
    expect(sarvam.sent[0]?.json).toMatchObject({
      source_language_code: from,
      target_language_code: to,
      model: 'sarvam-translate:v1',
    })
  })

  it.each([
    ['a letter already in the right language', LETTER, 'ta-IN'],
    ['an empty letter', ' \n', 'en-IN'],
  ] as const)('asks nothing about %s', async (_what, text, from) => {
    const sarvam = createStandInProducts()
    expect(await translate(sarvam, text, from, 'ta-IN')).toEqual({ value: text })
    expect(sarvam.sent).toEqual([])
  })
})

describe('a letter longer than Sarvam takes at once', () => {
  it('goes in parts that end with a sentence, and each word goes once', async () => {
    const sarvam = createStandInProducts()
    await translate(sarvam, LONG)
    const parts = asked(sarvam)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((part) => part.length <= MOST && part.trimEnd().endsWith('.'))).toBe(true)
    // Every character costs money.
    expect(parts.flatMap(words).toSorted()).toEqual(words(LONG).toSorted())
    expect(parts.length).toBeLessThanOrEqual(Math.ceil(LONG.length / MOST) + 1)
  })

  it('keeps every space and new paragraph between the parts', async () => {
    const { value } = await translate(createStandInProducts(), LONG)
    expect(value?.replaceAll('[ta-IN] ', '')).toBe(LONG)
  })

  it.each([
    ['a sentence that never ends', 'மாம்பழம் '.repeat(400).trim()],
    ['Hindi sentences', 'आम बहुत मीठे थे। '.repeat(200).trim()],
  ])('never cuts a word of %s', async (_what, text) => {
    const sarvam = createStandInProducts()
    await translate(sarvam, text)
    const parts = asked(sarvam)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((part) => part.length <= MOST)).toBe(true)
    expect(parts.flatMap(words).toSorted()).toEqual(words(text).toSorted())
  })

  it.each([
    [429, 'retry'],
    [402, 'wait_for_credits'],
  ])('says the first part was paid for when the second is refused with %d', async (code, next) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('translate', (_sent, times) =>
      times === 2 ? new Response('', { status: code }) : Response.json({ translated_text: 'நன்றி' }),
    )
    expect((await translate(sarvam, LONG)).error).toMatchObject({ failure: { charged: true, next } })
  })
})

it.each([
  ['nothing', {}],
  ['an empty translation', { translated_text: ' ' }],
  ['a number', { translated_text: 7 }],
  ['null', null],
])('cannot use an answer with %s', async (_what, answer) => {
  const sarvam = createStandInProducts()
  sarvam.answers.set('translate', () => Response.json(answer))
  expect((await translate(sarvam)).error).toMatchObject({ name: 'UnusableAnswer' })
})
