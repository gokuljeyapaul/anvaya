import type { Language } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { inNoTime, productIn } from '../support/products'
import { createStandInProducts, dictated, field, filesIn, LETTER } from '../support/sarvam-products'
import { VOICES } from '../support/made/voices'

type StandIn = ReturnType<typeof createStandInProducts>
interface Asked {
  language?: Language
  sound?: Uint8Array<ArrayBuffer> | string
}

function tidy({ ai }: StandIn, { language = 'en-IN', sound = VOICES['audio/webm']?.() ?? '' }: Asked = {}) {
  const port = productIn(ai, 'dictation')
  return inNoTime(() => port.tidy({ audio: new Blob([sound]).stream(), language }))
}

const running = (state: string) => Response.json({ job_id: 'letter-1', job_state: state, error: null, result: null })
const failedJob = (code: string) =>
  Response.json({ job_id: 'letter-1', job_state: 'Failed', error: { code, message: LETTER }, result: null })

describe('asking Dictate to write a letter', () => {
  // A clip may last only 30 seconds, and a letter is longer. A job costs the same.
  it('sends one job, waits for it, and then has it forgotten', async () => {
    const sarvam = createStandInProducts()
    expect(await tidy(sarvam)).toEqual({ value: { text: LETTER } })

    expect(sarvam.steps()).toEqual(['dictate', 'dictated', 'forget'])
    expect(sarvam.sent.every(({ limited }) => limited)).toBe(true)
    const [asked] = sarvam.sent
    if (!asked) throw new Error('Nothing was sent')
    expect(field(asked, 'language_code')).toBe('en-IN')
    // An unknown field is refused. Rules could change what somebody said.
    const allowed = ['file', 'language_code', 'mode', 'style', 'model']
    expect(asked.form.map(([name]) => name).filter((name) => !allowed.includes(name))).toEqual([])
    const style = field(asked, 'style')
    expect(typeof style === 'string' ? JSON.parse(style) : { preset: 'clean' }).toEqual({ preset: 'clean' })
    expect(['transcribe', undefined]).toContain(field(asked, 'mode'))
  })

  it.each(Object.keys(VOICES))('sends all of a recording, as %s', async (type) => {
    const sarvam = createStandInProducts()
    const sound = VOICES[type]?.() ?? new Uint8Array()
    await tidy(sarvam, { sound })
    const [file] = sarvam.sent[0] ? filesIn(sarvam.sent[0]) : []
    expect(file?.type).toBe(type)
    expect(new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer())).toEqual(sound)
  })

  it.each<[Language, string]>([
    ['od-IN', 'or-IN'],
    ['ta-IN', 'ta-IN'],
    ['ur-IN', 'ur-IN'],
  ])('calls %s by the code Dictate knows: %s', async (language, code) => {
    const sarvam = createStandInProducts()
    await tidy(sarvam, { language })
    expect(sarvam.sent[0] && field(sarvam.sent[0], 'language_code')).toBe(code)
  })

  it.each([
    ['nothing at all', new Uint8Array()],
    ['a photo', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46])],
  ])('sends nobody %s', async (_what, sound) => {
    const sarvam = createStandInProducts()
    const { error } = await tidy(sarvam, { sound })
    expect(error).toMatchObject({ failure: { charged: false, next: 'give_up' } })
    expect(sarvam.sent).toEqual([])
  })
})

describe('waiting for Dictate', () => {
  it('asks again every five seconds or more, and never sends the letter twice', async () => {
    const sarvam = createStandInProducts()
    const states = ['Accepted', 'Running', 'Pending', 'Running']
    sarvam.answers.set('dictated', (_sent, times) => {
      const state = states[times - 1]
      return state ? running(state) : Response.json(dictated())
    })
    expect(await tidy(sarvam)).toEqual({ value: { text: LETTER } })
    expect(sarvam.paid()).toHaveLength(1)
    const asked = sarvam.sent.filter(({ step }) => step === 'dictated').map(({ at }) => at)
    expect(asked).toHaveLength(5)
    expect(asked.slice(1).every((at, i) => at - (asked[i] ?? 0) >= 5000)).toBe(true)
  })

  // Every job is paid for, and there is no way to say "the same one again".
  it.each([429, 500, 503])('keeps asking after a %d, because the letter is already paid for', async (status) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', (_sent, times) =>
      times < 3 ? new Response(LETTER, { status }) : Response.json(dictated()),
    )
    expect(await tidy(sarvam)).toEqual({ value: { text: LETTER } })
    expect(sarvam.paid()).toHaveLength(1)
  })

  it('stops waiting in the end, and never asks to pay for the same letter again', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => running('Running'))
    const { error } = await tidy(sarvam)
    expect(error).toMatchObject({ failure: { charged: true, next: 'give_up' } })
    expect(sarvam.paid()).toHaveLength(1)
  })

  it('keeps the letter even when Dictate would not forget it', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('forget', () => new Response(null, { status: 503 }))
    expect(await tidy(sarvam)).toEqual({ value: { text: LETTER } })
  })
})

describe('when Dictate has no letter to give', () => {
  it.each([
    ['invalid_audio', 'give_up'],
    ['audio_too_long', 'give_up'],
    ['asr_error', 'retry'],
  ])('pays nothing for a job that failed with %s', async (code, next) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => failedJob(code))
    const { error } = await tidy(sarvam)
    expect(error).toMatchObject({ failure: { charged: false, next } })
    expect(String(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toContain('forget')
  })

  // The words are then only what was heard, with every "um". Those parts are free.
  it.each([
    ['none of it was', [{ text: `um ${LETTER}`, degraded: 'llm_timeout' }], false],
    [
      'half of it was',
      [
        { text: LETTER, degraded: null },
        { text: 'um Love, Paati', degraded: 'llm_error' },
      ],
      true,
    ],
  ])('never passes off words as tidied when %s', async (_what, sections, charged) => {
    const sarvam = createStandInProducts()
    const text = sections.map((one) => one.text).join('\n\n')
    sarvam.answers.set('dictated', () => Response.json(dictated(text, sections)))
    const { error } = await tidy(sarvam)
    expect(error).toMatchObject({ failure: { charged, next: 'retry' } })
  })

  it('gives up on a recording in which nobody speaks', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => Response.json(dictated('  ', [])))
    const { error } = await tidy(sarvam)
    expect(error).toMatchObject({ failure: { charged: true, next: 'give_up' } })
  })

  it.each([
    ['no result', { ...dictated(), result: null }],
    ['no text', { ...dictated(), result: { ...dictated().result, text: undefined } }],
    ['null', null],
  ])('cannot use a finished job with %s', async (_what, answer) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => Response.json(answer))
    expect((await tidy(sarvam)).error).toMatchObject({ name: 'UnusableAnswer' })
  })
})
