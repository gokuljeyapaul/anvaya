import type { EmailPort } from '../../api/src/integrations/ports'
import { built } from './providers'

/** Made up. */
export const RESEND = { apiKey: 're_made_up_key_1974', from: 'Anvaya <hello@anvaya.test>' }
export const RESEND_SETTINGS = { RESEND_API_KEY: RESEND.apiKey, EMAIL_FROM: RESEND.from }

interface Mail {
  from: string
  to: string
  subject: string
  text: string
}
export interface StandInResend {
  send: typeof fetch
  /** Every request, delivered or not. */
  asked: { key: string; mail: Mail }[]
  /** What arrived in somebody's inbox. */
  delivered: Mail[]
  /** Replaces the good answer while it is set. */
  answer: (() => Response | Promise<Response>) | null
  /** Delivers, but the answer never comes back. */
  losesAnswers: boolean
}

/** What Resend says when it won't, with the address in it as the real one does. */
export const refusal = (status: number, name: string) => () =>
  Response.json({ statusCode: status, name, message: `${name}: meera@example.com` }, { status })

function wrongWith({ url, method, headers }: Request): Response | null {
  if (url !== 'https://api.resend.com/emails' || method !== 'POST') return refusal(404, 'not_found')()
  if (headers.get('authorization') !== `Bearer ${RESEND.apiKey}`) return refusal(401, 'invalid_api_key')()
  const key = headers.get('idempotency-key') ?? ''
  return key.length > 256 ? refusal(400, 'invalid_idempotency_key')() : null
}

/** Resend, with only the one request we make of it. The same key is never delivered twice. */
export function createStandInResend(): StandInResend {
  const seen = new Map<string, string>()
  const service: StandInResend = {
    asked: [],
    delivered: [],
    answer: null,
    losesAnswers: false,
    async send(input, init) {
      const request = new Request(input, init)
      const wrong = wrongWith(request)
      if (wrong) return wrong
      const text = await request.text()
      const mail = JSON.parse(text) as Omit<Mail, 'to'> & { to: string | string[] }
      const key = request.headers.get('idempotency-key') ?? ''
      service.asked.push({ key, mail: { ...mail, to: String(mail.to) } })
      if (service.answer) return service.answer()
      const before = seen.get(key)
      if (before !== undefined && before !== text) return refusal(409, 'invalid_idempotent_request')()
      if (before === undefined) service.delivered.push({ ...mail, to: String(mail.to) })
      if (key !== '') seen.set(key, text)
      if (service.losesAnswers) throw new TypeError('The connection was lost')
      return Response.json({ id: 'made-up-id' })
    },
  }
  return service
}

export async function sendsWithResend(resend: StandInResend): Promise<EmailPort> {
  const create = (await built('integrations/resend/index.ts', 'createResendEmail')) as (needs: object) => EmailPort
  return create({ ...RESEND, send: resend.send })
}
