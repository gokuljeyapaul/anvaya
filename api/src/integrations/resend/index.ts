import { jsonFrom } from '../json-from'
import { EmailFailed } from '../ports'
import type { EmailPort } from '../ports'
import { NotReached, reach } from '../reach'

const ADDRESS = 'https://api.resend.com/emails'
const LONGEST_WAIT_MS = 10_000

export interface ResendNeeds {
  apiKey: string
  /** Such as Anvaya <hello@example.com>. Resend must know that domain is ours. */
  from: string
  send: typeof fetch
}

/** Resend delivers an email once however often it is asked, if the key is the same. It remembers a key for a day. */
export function createResendEmail({ apiKey, from, send }: ResendNeeds): EmailPort {
  return {
    async send({ key, to, subject, text }) {
      const response = await reach('Resend', send, ADDRESS, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': key },
        body: JSON.stringify({ from, to, subject, text }),
        waitMs: LONGEST_WAIT_MS,
      }).catch((error: unknown) => {
        throw new EmailFailed(error instanceof NotReached ? error.name : 'unknown', 'retry')
      })
      if (response.ok) {
        await response.body?.cancel()
        return
      }
      const why = await reasonIn(response)
      // It sent this one before. A name in it has changed since, and nobody needs to hear of that twice.
      if (why === 'invalid_idempotent_request') return
      throw new EmailFailed(why ?? `Resend${String(response.status)}`, whatNext(response.status, why))
    },
  }
}

/** Only its own word for it. The message beside that repeats the address. */
async function reasonIn(response: Response): Promise<string | null> {
  const { name } = ((await jsonFrom(response).catch(() => null)) ?? {}) as { name?: unknown }
  return typeof name === 'string' && /^\w{1,60}$/.test(name) ? name : null
}

function whatNext(status: number, why: string | null): EmailFailed['next'] {
  if (why === 'daily_quota_exceeded' || why === 'monthly_quota_exceeded') return 'wait_for_allowance'
  // Something about this very email. Anything else is their trouble, or a setting somebody will put right.
  return status === 400 || status === 422 ? 'give_up' : 'retry'
}
