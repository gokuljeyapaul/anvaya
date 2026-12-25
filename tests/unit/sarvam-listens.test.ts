import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSarvamSafety } from '../../api/src/integrations/sarvam'
import { STILL_LISTENING } from '../../api/src/integrations/safety-port'

const SOUND = { path: 'made-up', contentType: 'audio/wav', bytes: 12, bytes: WAV.length }
const WAV = new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt ')
const HEARD = { text: 'I went.', transcript: 'um I, I went', sections: [], usage: { audio_duration_s: 61 } }
const done = (result: object) => ({ job_state: 'Completed', result })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** Dictate, which says these one after the other whenever somebody looks. The last goes on for ever. */
function dictate(...looks: object[]) {
  const asked: string[] = []
  const send: typeof fetch = (url, init) => {
    const method = init?.method ?? 'GET'
    asked.push(`${method} ${new URL(url as string).pathname}`)
    if (method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }))
    if (method === 'POST') return Promise.resolve(Response.json({ job_id: 'job-1' }, { status: 202 }))
    return Promise.resolve(Response.json(looks.length > 1 ? looks.shift() : looks[0]))
  }
  const files = { read: () => Promise.resolve(new Blob([WAV]).stream()) }
  const started = vi.fn(() => Promise.resolve())
  const listen = async (jobId: string | null = null) => {
    const heard = createSarvamSafety({ apiKey: 'made-up', send }, files).listen(SOUND, { jobId, started })
    const ended = heard.catch((error: unknown) => error)
    await vi.runAllTimersAsync()
    return ended
  }
  return { asked, started, listen }
}

it('hears every word as it was said, tells at once what is paid for, and has it forgotten', async () => {
  const { asked, started, listen } = dictate({ job_state: 'Running' }, done(HEARD))
  expect(await listen()).toEqual({ text: 'um I, I went', seconds: 61 })
  expect(started).toHaveBeenCalledExactlyOnceWith('job-1')
  expect(asked.filter((one) => one.startsWith('POST'))).toHaveLength(1)
  expect(asked.at(-1)).toBe('DELETE /v2/dictate/jobs/job-1')
})

it('goes on with work that is paid already, and says so when it still isn’t done', async () => {
  const going = dictate({ job_state: 'Running' })
  expect(await going.listen('job-1')).toMatchObject({ name: STILL_LISTENING, failure: { charged: true } })
  expect(going.started).not.toHaveBeenCalled()
  expect(going.asked.every((one) => one === 'GET /v2/dictate/jobs/job-1')).toBe(true)
  expect(await dictate(done(HEARD)).listen('job-1')).toMatchObject({ seconds: 61 })
})

it.each([
  ['a part that nobody could hear', { ...HEARD, sections: [{ degraded: null }, { degraded: 'asr_failed' }] }],
  ['only the tidied words', { ...HEARD, transcript: undefined }],
  ['no length', { ...HEARD, usage: {} }],
])('never passes on less than all of it: %s', async (_what, result) => {
  expect(await dictate(done(result)).listen()).toMatchObject({ name: 'UnusableAnswer' })
})

it('costs nothing when it failed, and a recording that can never be heard isn’t tried again', async () => {
  const failed = (code: string) => dictate({ job_state: 'Failed', error: { code } }).listen()
  expect(await failed('invalid_audio')).toMatchObject({ failure: { charged: false, next: 'give_up' } })
  expect(await failed('internal')).toMatchObject({ failure: { charged: false, next: 'retry' } })
})
