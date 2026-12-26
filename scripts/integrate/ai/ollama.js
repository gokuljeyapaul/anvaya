import { TextDecoderStream } from 'node:stream/web'
import { settings } from './settings.js'

const MINUTE = 60_000

/**
 * @typedef {{ tokensIn: number, tokensOut: number, seconds: number }} Cost
 * @typedef {{ ok: true, text: string } & Cost | { ok: false, why: string } & Cost} Said
 */

/**
 * Asks one model once, and never throws. What went wrong is told in our own words, so that nothing of the key or of the
 * line gets into a file that others can read.
 * @param {{ key: string, model: string, messages: { role: string, content: string }[], send: typeof fetch, tokens?: number }} question
 * @returns {Promise<Said>}
 */
export async function askModel({ key, model, messages, send, tokens = settings.answerTokens }) {
  const began = Date.now()
  const cost = { tokensIn: 0, tokensOut: 0, seconds: 0 }
  const end = (/** @type {{ ok: true, text: string } | { ok: false, why: string }} */ said) => ({
    ...said,
    ...cost,
    seconds: Math.round((Date.now() - began) / 1000),
  })
  try {
    const response = await send(settings.address, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        think: settings.think,
        options: { temperature: 0, num_predict: tokens },
      }),
      // The key goes to this address and to no other.
      redirect: 'error',
      signal: AbortSignal.timeout(settings.minutesForACall * MINUTE),
    })
    if (!response.ok || !response.body) return end({ ok: false, why: `it answered ${String(response.status)}` })
    return end(await readStream(response.body, cost))
  } catch (error) {
    const isLate = error instanceof Error && error.name === 'TimeoutError'
    return end({ ok: false, why: isLate ? 'it took too long' : 'it could not be reached, or its answer broke off' })
  }
}

/** @type {(body: ReadableStream<Uint8Array>, cost: Cost) => Promise<{ ok: true, text: string } | { ok: false, why: string }>} */
async function readStream(body, cost) {
  const most = settings.size.answerLetters
  let [text, waiting] = ['', '']
  for await (const piece of body.pipeThrough(new TextDecoderStream())) {
    const lines = (waiting + piece).split('\n')
    waiting = lines.pop() ?? ''
    for (const line of lines.filter((one) => one.trim() !== '')) {
      const said = JSON.parse(line)
      if (said.error) return { ok: false, why: 'it reported trouble of its own' }
      text += said.message?.content ?? ''
      if (text.length > most) return { ok: false, why: 'its answer was much too long' }
      if (!said.done) continue
      cost.tokensIn = Number(said.prompt_eval_count) || 0
      cost.tokensOut = Number(said.eval_count) || 0
      const isWhole = said.done_reason === 'stop'
      return isWhole ? { ok: true, text } : { ok: false, why: 'it had no room left to finish its answer' }
    }
    if (waiting.length > most) return { ok: false, why: 'its answer was much too long' }
  }
  return { ok: false, why: 'its answer broke off' }
}
