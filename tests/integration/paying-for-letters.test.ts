import { beforeEach, describe, expect, it } from 'vitest'
import type { AiPorts, DatabasePort } from '../../api/src/integrations/ports'
import { createPaidAi } from '../../api/src/jobs/paid-ai'
import type { PaidAi } from '../../api/src/jobs/paid-ai'
import { jpeg } from '../support/made/jpeg'
import { VOICES } from '../support/made/voices'
import { emptyDatabase } from '../support/products'
import { createStandInProducts, dictated } from '../support/sarvam-products'

/** Half an hour at 50 paise. */
const SET_ASIDE = 1500
let db: DatabasePort

beforeEach(async () => {
  db = await emptyDatabase()
})

/** What the job steps are given for letters and pages. Whose share it is taken from is tested by itself. */
const paying = (ai: AiPorts, limit = 2000): PaidAi =>
  createPaidAi(db, ai, { dailyLimitPaise: limit, dailySharePaise: limit })({ pays: null, allows: null })

async function spent(): Promise<number> {
  const [row] = await db.query<{ paise: number }>('select coalesce(sum(paise), 0)::int as paise from spending')
  return row?.paise ?? -1
}
const HALF_AN_HOUR = 1800
const letter = (seconds = HALF_AN_HOUR) => ({
  open: () => Promise.resolve(new Blob([VOICES['audio/wav']?.() ?? '']).stream()),
  bytes: VOICES['audio/wav']?.().length ?? 0,
  seconds,
  language: 'en-IN' as const,
})
const page = () => Promise.resolve(jpeg().buffer)
const two = () => ({ pages: [page, page], language: 'en-IN' as const })
const lasting = (seconds: number) => {
  const answer = dictated()
  const usage = { ...answer.result.usage, audio_duration_s: seconds }
  return Response.json({ ...answer, result: { ...answer.result, usage } })
}
const working = () => Response.json({ job_id: 'letter-1', job_state: 'Running', error: null, result: null })

describe('paying for a letter', () => {
  it('sets aside what it lasts, and looking changes nothing however often', async () => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', (_sent, times) => (times < 4 ? working() : lasting(8.4)))
    const paid = paying(sarvam.ai)
    const { jobId } = await paid.startTidying(letter())
    expect(await spent()).toBe(SET_ASIDE)
    for (let look = 0; look < 5; look += 1) await paid.fetchLetter(jobId)
    await paid.forgetLetter(jobId)
    expect(await spent()).toBe(SET_ASIDE)
  })

  it.each([
    ['a short letter', 8.4, 7],
    ['exactly half an hour', 1800, 1500],
    ['longer than that, even past the limit', 2700, 2250],
  ])('then counts the real seconds: %s', async (_what, long, paise) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictated', () => lasting(long))
    const paid = paying(sarvam.ai)
    const { jobId } = await paid.startTidying(letter())
    const found = await paid.fetchLetter(jobId)
    if (found.status !== 'done') throw new Error('No letter')
    await db.transaction((tx) => paid.countSeconds(tx, found.seconds, HALF_AN_HOUR))
    expect(await spent()).toBe(paise)
  })

  it('sets aside every minute that has begun', async () => {
    await paying(createStandInProducts().ai).startTidying(letter(61))
    expect(await spent()).toBe(100)
  })

  // Two workers may find the same letter. Only the one that keeps it counts it.
  it('counts nothing when the letter was not kept', async () => {
    const paid = paying(createStandInProducts().ai)
    await paid.startTidying(letter())
    const keeping = db.transaction(async (tx) => {
      await paid.countSeconds(tx, 8.4, HALF_AN_HOUR)
      throw new Error('Somebody else kept it')
    })
    await expect(keeping).rejects.toThrow('Somebody else kept it')
    expect(await spent()).toBe(SET_ASIDE)
  })

  it('gives everything back once, for a job that failed and was free', async () => {
    const sarvam = createStandInProducts()
    const failed = { job_id: 'letter-1', job_state: 'Failed', error: { code: 'asr_error', message: '' }, result: null }
    sarvam.answers.set('dictated', () => Response.json(failed))
    const paid = paying(sarvam.ai)
    const { jobId } = await paid.startTidying(letter())
    for (let look = 0; look < 3; look += 1) {
      await expect(paid.fetchLetter(jobId)).rejects.toMatchObject({ failure: { charged: false } })
    }
    expect(await spent()).toBe(SET_ASIDE)
    await db.transaction((tx) => paid.countSeconds(tx, 0, HALF_AN_HOUR))
    expect(await spent()).toBe(0)
  })

  it.each([
    [429, 0],
    [503, SET_ASIDE],
  ])('gives it back when Dictate refused it, but not when it may have started: %d', async (status, paise) => {
    const sarvam = createStandInProducts()
    sarvam.answers.set('dictate', () => new Response(null, { status }))
    await expect(paying(sarvam.ai).startTidying(letter())).rejects.toBeInstanceOf(Error)
    expect(await spent()).toBe(paise)
  })
})

it('pays for pages when they are sent, and never for looking', async () => {
  const sarvam = createStandInProducts()
  const paid = paying(sarvam.ai)
  const { jobId } = await paid.startReading(two())
  expect(await spent()).toBe(100)
  for (let look = 0; look < 3; look += 1) await paid.fetchReading(jobId)
  expect(await spent()).toBe(100)
})

it('sends nothing past the daily limit, but still brings what is already paid for', async () => {
  const sarvam = createStandInProducts()
  const paid = paying(sarvam.ai, 0)
  await expect(paid.startTidying(letter())).rejects.toThrow()
  await expect(paid.startReading(two())).rejects.toThrow()
  expect(sarvam.sent).toEqual([])
  expect(await paid.fetchLetter('letter-1')).toMatchObject({ status: 'done' })
  expect(await paid.fetchReading('pages-1')).toMatchObject({ status: 'done' })
})
