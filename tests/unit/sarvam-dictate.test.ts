import type { Language } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { atOnce, productIn, shownBy } from '../support/products'
import { createStandInProducts, dictated, field, filesIn, LETTER, wordsSent } from '../support/sarvam-products'
import { VOICES } from '../support/made/voices'
import { SECRETS } from '../support/sarvam'

type StandIn = ReturnType<typeof createStandInProducts>
interface Asked {
  language?: Language
  sound?: Uint8Array<ArrayBuffer> | string
}

const start = ({ ai }: StandIn, { language = 'en-IN', sound = VOICES['audio/webm']?.() ?? '' }: Asked = {}) =>
  atOnce(() => productIn(ai, 'dictation').startTidying({ audio: new Blob([sound]).stream(), language }))
const look = ({ ai }: StandIn) => atOnce(() => productIn(ai, 'dictation').fetchLetter('letter-1'))
const forget = ({ ai }: StandIn) => atOnce(() => productIn(ai, 'dictation').forgetLetter('letter-1'))

const DONE = { value: { status: 'done', text: LETTER, seconds: 8.4 } }
const inState = (state: string) => Response.json({ job_id: 'letter-1', job_state: state, error: null, result: null })
const failedJob = (code: string) =>
  Response.json({ job_id: 'letter-1', job_state: 'Failed', error: { code, message: LETTER }, result: null })
const notFound = () => Response.json({ error: { code: 'not_found_error', message: LETTER } }, { status: 404 })

describe('asking Dictate to write a letter', () => {
  // A clip may last only 30 seconds, and a letter is longer. A job costs the same.
  it('sends one job, and comes back with its id instead of waiting', async () => {
    const sarvam = createStandInProducts()
    expect(await start(sarvam)).toEqual({ value: { jobId: 'letter-1' } })

    expect(sarvam.steps()).toEqual(['dictate'])
    const [asked] = sarvam.sent
    if (!asked) throw new Error('Nothing was sent')
    expect(asked.limited).toBe(true)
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
    await start(sarvam, { sound })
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
    await start(sarvam, { language })
    expect(sarvam.sent[0] && field(sarvam.sent[0], 'language_code')).toBe(code)
  })

  it.each([
    ['nothing at all', new Uint8Array()],
    ['a photo', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46])],
  ])('sends nobody %s', async (_what, sound) => {
    const sarvam = createStandInProducts()
    const { error } = await start(sarvam, { sound })
    expect(error).toMatchObject({ failure: { charged: false, next: 'give_up' } })
    expect(sarvam.sent).toEqual([])
  })

  it('cannot use a job without an id', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictate', () => Response.json({ job_state: 'Accepted' }, { status: 202 }))
    expect((await start(sarvam)).error).toMatchObject({ name: 'UnusableAnswer' })
  })
})

describe('looking for a letter', () => {
  it('brings it with its seconds, and has it deleted there', async () => {
    const sarvam = createStandInProducts()
    expect(await look(sarvam)).toEqual(DONE)
    expect(sarvam.steps()).toEqual(['dictated', 'forget'])
    expect(sarvam.sent.every(({ limited }) => limited)).toBe(true)
    for (const one of sarvam.sent) {
      expect(one.headers.get('api-subscription-key')).toBe(SECRETS.SARVAM_API_KEY)
      expect(wordsSent(one).split(SECRETS.SARVAM_API_KEY)).toHaveLength(2)
    }
  })

  it.each(['Accepted', 'Pending', 'Running'])('looks once, and says it is still working: %s', async (state) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => inState(state))
    expect(await look(sarvam)).toEqual({ value: { status: 'working' } })
    expect(sarvam.steps()).toEqual(['dictated'])
  })

  it.each([
    ['Dictate is busy', () => new Response(LETTER, { status: 503 })],
    ['it is still working', () => new Response(LETTER, { status: 409 })],
    ['it is gone already', notFound],
    ['the line drops', () => Promise.reject(new TypeError('fetch failed'))],
  ])('keeps the letter when it cannot be deleted because %s', async (_why, answer) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('forget', answer)
    expect(await look(sarvam)).toEqual(DONE)
    expect(sarvam.steps()).toEqual(['dictated', 'forget'])
  })

  // The letter is still there, and already paid for. Deleting it now would lose it.
  it.each([429, 500, 503])('can look again after a %d', async (status) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => new Response(LETTER, { status }))
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name: `Sarvam${String(status)}`, failure: { next: 'retry' } })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['dictated'])
  })

  it.each([
    ['a page of HTML', () => new Response(`<html>${LETTER}</html>`)],
    ['null', () => Response.json(null)],
    ['a state nobody has heard of', () => inState('Resting')],
  ])('cannot use %s, and deletes nothing', async (_what, answer) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', answer)
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name: 'UnusableAnswer' })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['dictated'])
  })
})

describe('when Dictate has no letter to give', () => {
  // Dictate bills none of these. Expired means it never finished in six hours.
  it.each([
    ['invalid_audio', 'DictationFailed', 'give_up'],
    ['audio_too_long', 'DictationFailed', 'give_up'],
    ['asr_error', 'DictationFailed', 'retry'],
    ['processing_failed', 'DictationFailed', 'retry'],
    ['expired', 'DictationExpired', 'retry'],
  ])('pays nothing for a job that ended with %s', async (code, name, next) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => failedJob(code))
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name, failure: { charged: false, next } })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['dictated', 'forget'])
  })

  // Never made, deleted, or more than seven days old: Dictate says the same about all three. It may have been paid for.
  it('says when it knows no such job', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', notFound)
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name: 'DictationUnknown', failure: { charged: true, next: 'give_up' } })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['dictated'])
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
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name: 'DictationNotTidied', failure: { charged, next: 'retry' } })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['dictated', 'forget'])
  })

  it('gives up on a recording in which nobody speaks', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => Response.json(dictated('  ', [])))
    const { error } = await look(sarvam)
    expect(error).toMatchObject({ name: 'NothingHeard', failure: { charged: true, next: 'give_up' } })
    expect(sarvam.steps()).toEqual(['dictated', 'forget'])
  })

  it.each([
    ['no result', { ...dictated(), result: null }],
    ['no text', { ...dictated(), result: { ...dictated().result, text: undefined } }],
    ['no seconds, which is what it cost', { ...dictated(), result: { ...dictated().result, usage: undefined } }],
  ])('cannot use a finished job with %s', async (_what, answer) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => Response.json(answer))
    expect((await look(sarvam)).error).toMatchObject({ name: 'UnusableAnswer' })
  })
})

describe('forgetting a letter we gave up on', () => {
  it('deletes it, and may be asked again', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('forget', (_sent, times) => (times < 3 ? new Response(null, { status: 204 }) : notFound()))
    for (let time = 0; time < 3; time += 1) expect(await forget(sarvam)).toEqual({ value: { status: 'forgotten' } })
    expect(sarvam.steps()).toEqual(['forget', 'forget', 'forget'])
  })

  // Deleting doesn't stop a job, so somebody has to come back later.
  it('says when it is too early, because the job is still working', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('forget', () => Response.json({ error: { message: LETTER } }, { status: 409 }))
    expect(await forget(sarvam)).toEqual({ value: { status: 'working' } })
    expect(sarvam.steps()).toEqual(['forget'])
  })

  it.each([401, 429, 500, 503])('never says a letter is gone after a %d', async (status) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('forget', () => new Response(LETTER, { status }))
    const { error } = await forget(sarvam)
    expect(error).toMatchObject({ name: `Sarvam${String(status)}`, failure: { next: 'retry' } })
    expect(shownBy(error)).not.toContain('mangoes')
    expect(sarvam.steps()).toEqual(['forget'])
  })
})
