import { beforeAll, describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'
import { createFakeAi } from '../../api/src/integrations/fake'
import type { AiPorts } from '../../api/src/integrations/ports'
import { jpeg } from '../support/made/jpeg'
import { VOICES } from '../support/made/voices'
import { aYes, atOnce, priceIn, productIn, SETTINGS, shownBy } from '../support/products'
import type { Product } from '../support/products'
import { createStandInProducts, wordsSent } from '../support/sarvam-products'
import { openProviders, refusalOf } from '../support/providers'
import { SECRETS } from '../support/sarvam'

/** The family knows how long Sarvam keeps their pages. */
const TOLD = { AI_PAGES_KEPT_BY_SARVAM: 'accepted' }
const LETTER = 'My dear Meera, the mangoes came.'
const NAMES = Object.keys(SETTINGS) as Product[]
const FIRST = { dictation: 'dictate', pages: 'parse', translation: 'translate', cloneVoice: 'clone' } as const
const open = openProviders()
let yes: unknown

beforeAll(async () => {
  yes = await aYes().catch(() => null)
})

const jobs: Record<Product, (ai: AiPorts) => Promise<unknown>> = {
  dictation: (ai) =>
    productIn(ai, 'dictation').startTidying({
      audio: new Blob([sound()]).stream(),
      bytes: sound().length,
      language: 'en-IN',
    }),
  pages: (ai) => productIn(ai, 'pages').startReading({ pages: [jpeg().buffer], language: 'en-IN' }),
  translation: (ai) => productIn(ai, 'translation').translate({ text: LETTER, from: 'en-IN', to: 'ta-IN' }),
  cloneVoice: (ai) =>
    productIn(ai, 'cloneVoice').readAloud({ sample: sound().buffer, text: LETTER, language: 'en-IN', consent: yes }),
}
const sound = () => VOICES['audio/wav']?.() ?? new Uint8Array()

describe.each(NAMES)('%s', (product) => {
  const setting = SETTINGS[product]
  const run = (ai: AiPorts) => atOnce(() => jobs[product](ai))
  /** Sarvam's answer to the paid request quotes the letter, a name and the key. */
  const failing = async (status: number) => {
    const sarvam = createStandInProducts()
    const says = JSON.stringify({ error: { message: `${LETTER} ${SECRETS.SARVAM_API_KEY}` } })
    sarvam.answers.set(FIRST[product], () => new Response(says, { status }))
    return { sarvam, ...(await run(sarvam.ai)) }
  }

  it('is rehearsed when nothing is chosen, with no network and no cost', async () => {
    const sarvam = createStandInProducts({ AI: 'rehearsal' })
    const { value } = await run(sarvam.ai)
    expect(value).toBeTruthy()
    expect(sarvam.sent).toEqual([])
  })

  it('notes that it was asked, and can be told to fail', async () => {
    const fake = createFakeAi()
    await run(chooseAi({}, undefined, fake))
    expect(fake.calls).toHaveLength(1)
    fake.broken.add(fake.calls[0] ?? '')
    expect((await run(chooseAi({}, undefined, fake))).error).toBeInstanceOf(Error)
  })

  it('follows its own setting, or else AI', async () => {
    const own = createStandInProducts({ AI: 'rehearsal', [setting]: 'sarvam' })
    await run(own.ai)
    expect(own.paid()).toHaveLength(1)
    const rehearsed = createStandInProducts({ AI: 'sarvam', [setting]: 'rehearsal' })
    await run(rehearsed.ai)
    expect(rehearsed.sent).toEqual([])
  })

  it('refuses somebody who cannot do it', () => {
    const settings = { [setting]: 'ollama', OLLAMA_API_KEY: 'another-secret-key', OLLAMA_MODEL: 'some-model' }
    expect(() => chooseAi(settings)).toThrow(`ollama cannot do this job: ${setting}`)
    expect(() => chooseAi({ [setting]: 'nobody' })).toThrow(`${setting}=nobody is not a provider`)
  })

  it.each(['rehearsal', 'ollama'])('is never pretended by %s in the live app', async (name) => {
    const live = {
      APP_ENV: 'live',
      DATABASE: 'supabase',
      FILES: 'r2',
      SIGN_IN: 'supabase',
      AI: 'sarvam',
      ...SECRETS,
      ...TOLD,
    }
    const refusal = await refusalOf(open, { ...live, [setting]: name })
    expect(refusal).toContain(`${setting}=${name}`)
    expect(refusal).toContain('live')
    expect(refusal).not.toContain('AI=sarvam')
  })

  it('has its own price, whoever does the rest', () => {
    const paise = { dictation: 50, pages: 50, translation: 200, cloneVoice: 200 }[product]
    expect(priceIn(chooseAi({ ...SECRETS, AI: 'sarvam' }), product)).toBe(paise)
    expect(priceIn(chooseAi({ ...SECRETS, [setting]: 'sarvam' }), product)).toBe(paise)
  })

  it.each([401, 403])('knows a wrong key from empty credit: %d', async (status) => {
    const { error, sarvam } = await failing(status)
    expect(error).toMatchObject({ name: `Sarvam${String(status)}`, failure: { charged: false } })
    expect(error).not.toMatchObject({ failure: { next: 'wait_for_credits' } })
    expect(sarvam.sent).toHaveLength(1)
  })

  it('waits for credits when they are used up', async () => {
    const { error, sarvam } = await failing(402)
    expect(error).toMatchObject({ name: 'Sarvam402', failure: { charged: false, next: 'wait_for_credits' } })
    expect(sarvam.sent).toHaveLength(1)
  })

  // Sarvam may have done the work before it broke. Whether to pay again is for the caller to decide.
  it.each([429, 500, 503])('never sends the paid request again by itself after a %d', async (status) => {
    const { error, sarvam } = await failing(status)
    expect(error).toMatchObject({ failure: { charged: status >= 500, next: 'retry' } })
    expect(sarvam.sent).toHaveLength(1)
  })

  it.each([400, 403, 422, 500])(
    'never repeats the letter, a name or the key when Sarvam answers %d',
    async (status) => {
      const { error } = await failing(status)
      expect(error).toBeInstanceOf(Error)
      expect(shownBy(error)).not.toMatch(/Meera|mangoes|secret/u)
    },
  )

  it('cannot use an answer that is not JSON, and does not repeat it', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set(FIRST[product], () => new Response(`<html>${LETTER}</html>`))
    const { error } = await run(sarvam.ai)
    expect(error).toMatchObject({ name: 'UnusableAnswer' })
    expect(shownBy(error)).not.toMatch(/Meera|mangoes|secret/u)
    expect(sarvam.sent).toHaveLength(1)
  })

  it('shows the key to Sarvam only, and only where a key belongs', async () => {
    const sarvam = createStandInProducts()
    await run(sarvam.ai)
    expect(sarvam.sent.length).toBeGreaterThan(0)
    for (const one of sarvam.sent) {
      expect(one.url).toMatch(/^https:\/\/api\.sarvam\.ai\//u)
      expect(one.headers.get('api-subscription-key')).toBe(SECRETS.SARVAM_API_KEY)
      expect(wordsSent(one).split(SECRETS.SARVAM_API_KEY)).toHaveLength(2)
    }
  })
})

describe('looking for finished work', () => {
  it('is rehearsed too, with no network', async () => {
    const { ai, sent } = createStandInProducts({ AI: 'rehearsal' })
    const letters = productIn(ai, 'dictation')
    const letter = await atOnce(() => letters.fetchLetter('any-job'))
    expect(letter).toMatchObject({ value: { status: 'done' } })
    if (letter.value?.status !== 'done') throw new Error('No letter')
    expect(letter.value.text).toBeTruthy()
    expect(letter.value.seconds).toBeGreaterThan(0)
    expect(await atOnce(() => letters.forgetLetter('any-job'))).toEqual({ value: { status: 'forgotten' } })
    const reading = await atOnce(() => productIn(ai, 'pages').fetchReading('any-job'))
    expect(reading).toMatchObject({ value: { status: 'done', doubtful: [] } })
    expect(sent).toEqual([])
  })
})

it('sends nothing when pages are switched off, and every other job still works', async () => {
  const { ai, sent, steps } = createStandInProducts({ AI_PAGES: 'off' })
  const pages = productIn(ai, 'pages')
  const off = { name: 'PagesAreOff', failure: { charged: false, next: 'give_up' } }
  expect((await atOnce(() => jobs.pages(ai))).error).toMatchObject(off)
  expect((await atOnce(() => pages.fetchReading('pages-1'))).error).toMatchObject(off)
  expect(sent).toEqual([])
  await atOnce(() => jobs.dictation(ai))
  expect(steps()).toEqual(['dictate'])
})
