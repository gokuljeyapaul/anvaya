import { highestCost, realCost } from './money.js'
import { settings } from './settings.js'
import { askOnce, endedBy, TROUBLE } from './stream.js'

const PATIENCE_MS = 30_000
const NO_CREDIT = 402

/**
 * Asks one model at Token Factory once, and never throws. `cost` is in rupees: what it used, or the most it can have
 * been when nobody knows.
 * @param {import('./ollama.js').Question & { key: string, send: typeof fetch }} question
 * @returns {Promise<import('./ollama.js').Said & { cost: number }>}
 */
export async function askTokenFactory({ key, model, messages, send, tokens }) {
  const { address, think } = settings.tokenFactory
  /** @type {any} */
  let usage
  /** @type {unknown} */
  let reason
  const { answer, seconds, status } = await askOnce({
    ...{ address, send, headers: { 'api-subscription-key': key } },
    body: {
      ...{ model, messages, temperature: 0, max_tokens: tokens, reasoning_effort: think },
      ...{ stream: true, stream_options: { include_usage: true } },
    },
    readLine(line) {
      // The other lines only keep the connection open.
      if (!line.startsWith('data:')) return {}
      const data = line.slice('data:'.length).trim()
      if (data === '[DONE]') return { end: endedBy(reason) }
      const said = JSON.parse(data)
      if (said.error) return { end: TROUBLE }
      // It comes after the last word.
      usage = said.usage ?? usage
      const [choice] = said.choices ?? []
      reason = choice?.finish_reason ?? reason
      return { text: String(choice?.delta?.content ?? '') }
    },
  })
  const real = realCost(model, usage)
  // Whoever is turned away at the door pays nothing.
  const isRefused = status !== null && status >= 400 && status < 500
  const cost = real ?? (isRefused ? 0 : highestCost(model, messages, tokens))
  const [tokensIn, tokensOut] = real === null ? [0, 0] : [usage.prompt_tokens, usage.completion_tokens]
  const why = status === NO_CREDIT ? { why: 'it answered 402: there is no credit left' } : {}
  return { ...answer, ...why, tokensIn, tokensOut, seconds, cost }
}

/** Whether nothing costs more now than our settings say. Asked without the key. @param {typeof fetch} send */
export async function pricesStand(send) {
  const { list, prices } = settings.tokenFactory
  try {
    const answer = await send(list, { redirect: 'error', signal: AbortSignal.timeout(PATIENCE_MS) })
    const { data } = /** @type {any} */ (await answer.json())
    return Object.entries(prices).every(([model, ours]) => {
      const now = data.find((/** @type {any} */ { id }) => id === model)?.pricing
      const pairs = [
        [now?.input, ours.input],
        [now?.cached_input, ours.cached],
        [now?.output, ours.output],
      ]
      const isSameKind = now?.currency === 'INR' && now.unit === 'per_1m_tokens'
      return isSameKind && pairs.every(([price, most]) => typeof price === 'number' && price >= 0 && price <= most)
    })
  } catch {
    return false
  }
}
