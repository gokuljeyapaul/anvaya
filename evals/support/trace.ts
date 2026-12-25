import { AI_OUTCOMES, fingerprintOf } from '../../api/src/integrations/ai-call'
import type { AiCall } from '../../api/src/integrations/ai-call'
import { PLAYED_BACK, written } from '../../tests/support/recorded'
import { costOfThinking, priceOf, PRODUCTS, stepOf } from './steps'

/** The same as the app notes about each call, except that the job is one of the evals' own. */
export type EvalCall = Omit<AiCall, 'job'> & { job: string }

/** One call, with its words. The app never keeps those. Here every story is made up. */
export interface Trace {
  call: EvalCall
  input: unknown
  answer: unknown
}

/** Every report is read from the recordings, so what was asked a moment ago is remembered here. */
const askedNow = new Map<string, number>()

/** Passes everything on, and notes it in `traces`. */
export function traced(job: string, send: typeof fetch, traces: Trace[]): typeof fetch {
  const attempts = new Map<string, number>()
  return async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input)
    const start = performance.now()
    const response = await send(input, init)
    const body = await written(init.body)
    const request = `${init.method ?? 'GET'} ${url} ${body}`
    if (!response.headers.has(PLAYED_BACK)) askedNow.set(request, Math.round(performance.now() - start))
    const answer = await readable(response)
    const ms = askedNow.get(request) ?? null
    const attempt = (attempts.get(request) ?? 0) + 1
    attempts.set(request, attempt)
    traces.push({
      call: {
        ...{ job, attempt, ms, reused: ms === null, ...makerOf(url, init.method ?? 'GET', body) },
        ...{ ...tokensIn(answer), seconds: null, pages: null, paise: paiseFor(url, init, answer) },
        ...outcomeOf(response),
      },
      input: body,
      answer,
    })
    return response
  }
}

async function readable(response: Response): Promise<unknown> {
  const text = await response.clone().text()
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function makerOf(url: string, method: string, body: string): Pick<AiCall, 'provider' | 'model' | 'instructions'> {
  const { model, messages, questions } = fieldsOf(body)
  // Written the same way as in the app, so the same instructions have the same fingerprint.
  const system = messages?.find(({ role }) => role === 'system')?.content
  const orders = questions ? JSON.stringify(questions) : system
  const instructions = orders === undefined ? null : fingerprintOf(orders)
  if (new URL(url).hostname === 'ollama.com') return { provider: 'ollama', model: model ?? '', instructions }
  const step = stepOf(method, url)
  return { provider: 'sarvam', model: model ?? PRODUCTS[step] ?? step, instructions }
}

interface Fields {
  model?: string
  messages?: { role: string; content: string }[]
  questions?: unknown
}
/** A form is written as a list, and has none of these. */
const fieldsOf = (body: string): Fields => (body.startsWith('{') ? (JSON.parse(body) as Fields) : {})

function tokensIn(answer: unknown): Pick<AiCall, 'tokensIn' | 'tokensOut'> {
  const { usage } = (answer ?? {}) as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } }
  const count = (value: unknown) => (typeof value === 'number' ? value : null)
  return { tokensIn: count(usage?.prompt_tokens), tokensOut: count(usage?.completion_tokens) }
}

/** What it costs to ask, even when the answer was played back. Null for sound, which no recording keeps. */
function paiseFor(url: string, { method = 'GET', body }: RequestInit, answer: unknown): number | null {
  if (new URL(url).hostname === 'ollama.com') return 0
  const step = stepOf(method, url)
  if (!PRODUCTS[step]) return 0
  if (step === 'hear' || step === 'dictate') return null
  return (step === 'think' ? costOfThinking(answer) : null) ?? priceOf(step, body, null)
}

function outcomeOf({ ok, status }: Response): Pick<AiCall, 'outcome' | 'error'> {
  const [answered, , refused, failed] = AI_OUTCOMES
  if (ok) return { outcome: answered, error: null }
  return { outcome: status < 500 ? refused : failed, error: String(status) }
}
