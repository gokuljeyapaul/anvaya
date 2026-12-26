import { settings } from '../../scripts/integrate/ai/settings'

const { address, list, prices } = settings.tokenFactory

export interface Usage {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  prompt_tokens_details?: { cached_tokens: number } | null
}
export const USAGE: Usage = { prompt_tokens: 30_000, completion_tokens: 19_000, total_tokens: 49_000 }

const chunk = (delta: object, finish: string | null = null) => ({
  choices: [{ index: 0, delta, finish_reason: finish }],
})

/** What Token Factory streams, by its documents: the thinking, the answer, how it ended, and last what it used. */
export function factoryStream(
  text: string,
  { reason = 'stop', usage = USAGE, isWhole = true }: { reason?: string; usage?: Usage | null; isWhole?: boolean } = {},
): Response {
  const half = Math.ceil(text.length / 2)
  const said = [
    chunk({ role: 'assistant', content: '', reasoning_content: 'Let me see. ' }),
    chunk({ content: text.slice(0, half) }),
    chunk({ content: text.slice(half) }),
    chunk({}, reason),
    ...(usage ? [{ choices: [], usage }] : []),
  ]
  const lines = [
    ': still here',
    ...said.map((one) => `data: ${JSON.stringify(one)}`),
    ...(isWhole ? ['data: [DONE]'] : []),
  ]
  return new Response(lines.map((line) => `${line}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
}

/** The list that anybody may read. */
export const listOf = (changed: Record<string, object> = {}) => ({
  data: Object.entries(prices).map(([id, { input, cached, output }]) => ({
    id,
    pricing: { currency: 'INR', unit: 'per_1m_tokens', input, cached_input: cached, output, ...changed[id] },
  })),
})

interface Asked {
  url: string
  init: RequestInit & { body: string }
  body: Record<string, unknown> & { model: string }
}

/** Token Factory, saying these things one after the other. It fails a test that asks more often, or anybody else. */
export function standInTokenFactory(answers: (string | Response | Error)[], prices: object | Error = listOf()) {
  const asked: Asked[] = []
  const looked: (RequestInit | undefined)[] = []
  const send = (url: string, init: RequestInit & { body: string }) => {
    if (url === list) {
      looked.push(init)
      return prices instanceof Error ? Promise.reject(prices) : Promise.resolve(Response.json(prices))
    }
    asked.push({ url, init, body: JSON.parse(init.body) as Asked['body'] })
    const answer = url === address ? answers[asked.length - 1] : undefined
    if (answer === undefined) return Promise.reject(new Error('Asked too often, or at another place'))
    if (answer instanceof Error) return Promise.reject(answer)
    return Promise.resolve(typeof answer === 'string' ? factoryStream(answer) : answer)
  }
  return { asked, looked, send: send as unknown as typeof fetch }
}
