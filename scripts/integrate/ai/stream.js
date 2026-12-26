import { TextDecoderStream } from 'node:stream/web'
import { settings } from './settings.js'

const MINUTE = 60_000

/**
 * What one line says: more of the answer, or how it ended.
 * @typedef {{ ok: true } | { ok: false, why: string }} End
 * @typedef {(line: string) => { text?: string, end?: End }} ReadLine
 * @typedef {{ ok: true, text: string } | { ok: false, why: string }} Answer
 */

/**
 * Asks one model once, and never throws. What went wrong is told in our own words, so that nothing of the key or of the
 * line gets into a file that others can read.
 * @param {{ address: string, headers: Record<string, string>, body: object, send: typeof fetch, readLine: ReadLine }} question
 * @returns {Promise<{ answer: Answer, seconds: number, status: number | null }>} `status` is null when nobody answered
 */
export async function askOnce({ address, headers, body, send, readLine }) {
  const began = Date.now()
  /** @type {number | null} */
  let status = null
  const end = (/** @type {Answer} */ answer) => ({ answer, status, seconds: Math.round((Date.now() - began) / 1000) })
  try {
    const response = await send(address, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      // The key goes to this address and to no other.
      redirect: 'error',
      signal: AbortSignal.timeout(settings.minutesForACall * MINUTE),
    })
    status = response.status
    if (!response.ok || !response.body) return end({ ok: false, why: `it answered ${String(status)}` })
    return end(await readStream(response.body, readLine))
  } catch (error) {
    const isLate = error instanceof Error && error.name === 'TimeoutError'
    return end({ ok: false, why: isLate ? 'it took too long' : 'it could not be reached, or its answer broke off' })
  }
}

/** @type {(body: ReadableStream<Uint8Array>, readLine: ReadLine) => Promise<Answer>} */
async function readStream(body, readLine) {
  const most = settings.size.answerLetters
  let [text, waiting] = ['', '']
  for await (const piece of body.pipeThrough(new TextDecoderStream())) {
    const lines = (waiting + piece).split('\n')
    waiting = lines.pop() ?? ''
    for (const line of lines.filter((one) => one.trim() !== '')) {
      const said = readLine(line)
      text += said.text ?? ''
      if (text.length > most) return { ok: false, why: 'its answer was much too long' }
      if (said.end) return said.end.ok ? { ok: true, text } : said.end
    }
    if (waiting.length > most) return { ok: false, why: 'its answer was much too long' }
  }
  return { ok: false, why: 'its answer broke off' }
}

/** How an answer ended that has 'stop' as its reason when it is whole. @param {unknown} reason @returns {End} */
export const endedBy = (reason) =>
  reason === 'stop' ? { ok: true } : { ok: false, why: 'it had no room left to finish its answer' }

/** @type {End} */
export const TROUBLE = { ok: false, why: 'it reported trouble of its own' }
