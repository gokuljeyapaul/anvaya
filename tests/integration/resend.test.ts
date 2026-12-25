import { describe, expect, it } from 'vitest'
import { asPrinted } from '../support/housekeeping'
import { createStandInResend, refusal, RESEND, sendsWithResend } from '../support/resend'

const MAIL = {
  to: 'meera@example.com',
  subject: 'Arjun invited you to Raman family',
  text: 'Hello Meera,\n\nhttps://anvaya.test/join#a-private-token',
  key: 'invitation/7',
}

/** What we are told when an email could not be sent. */
async function failing(answer: () => Response | Promise<Response>): Promise<Error & { next?: string }> {
  const resend = createStandInResend()
  const email = await sendsWithResend(resend)
  resend.answer = answer
  const error: unknown = await email.send(MAIL).catch((one: unknown) => one)
  expect(error).toBeInstanceOf(Error)
  return error as Error
}

describe('sending with Resend', () => {
  it('sends plain words from our own address, with a key that keeps it to once', async () => {
    const resend = createStandInResend()
    const email = await sendsWithResend(resend)
    await email.send(MAIL)
    await email.send(MAIL)
    const { key, ...mail } = MAIL
    expect(resend.delivered).toEqual([{ from: RESEND.from, ...mail }])
    expect(resend.asked.map((one) => one.key)).toEqual([key, key])
  })

  // What to do next depends on whose trouble it is.
  it.each([
    ['nobody can be reached there', refusal(422, 'validation_error'), 'give_up'],
    ['it is busy', refusal(429, 'rate_limit_exceeded'), 'retry'],
    ['it is broken', refusal(500, 'application_error'), 'retry'],
    ['its answer is no answer', () => new Response('<html>', { status: 502 }), 'retry'],
    ['the same email is still on its way', refusal(409, 'concurrent_idempotent_requests'), 'retry'],
    ['our key is wrong, which somebody will put right', refusal(403, 'invalid_api_key'), 'retry'],
    ['the emails of the day are used up', refusal(429, 'daily_quota_exceeded'), 'wait_for_allowance'],
    ['the emails of the month are used up', refusal(429, 'monthly_quota_exceeded'), 'wait_for_allowance'],
    ['it can’t be reached', () => Promise.reject(new TypeError('fetch failed for meera@example.com')), 'retry'],
  ])('knows what to do when %s', async (_why, answer, next) => {
    const error = await failing(answer)
    expect(error.next).toBe(next)
    for (const word of ['meera', 'Arjun', 'Raman', 'a-private-token', RESEND.apiKey]) {
      expect(asPrinted(error).toLowerCase()).not.toContain(word.toLowerCase())
    }
  })

  it('is content when Resend knows the key already, even if a name has changed since', async () => {
    const resend = createStandInResend()
    const email = await sendsWithResend(resend)
    await email.send(MAIL)
    await email.send({ ...MAIL, subject: 'Arju invited you to Raman family' })
    expect(resend.delivered).toHaveLength(1)
  })

  it('does not wait for ever', async () => {
    const resend = createStandInResend()
    const asked: (AbortSignal | null | undefined)[] = []
    const email = await sendsWithResend({
      ...resend,
      send: (input, init) => {
        asked.push(init?.signal)
        return resend.send(input, init)
      },
    })
    await email.send(MAIL)
    expect(asked[0]).toBeInstanceOf(AbortSignal)
  })
})
