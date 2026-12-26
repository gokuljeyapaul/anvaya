import { settings } from './settings.js'
import { askOnce, endedBy, TROUBLE } from './stream.js'

/**
 * @typedef {{ model: string, messages: { role: string, content: string }[], tokens: number }} Question
 * @typedef {import('./stream.js').Answer & { tokensIn: number, tokensOut: number, seconds: number }} Said
 */

/** Asks one model at Ollama once, and never throws. @param {Question & { key: string, send: typeof fetch }} question @returns {Promise<Said>} */
export async function askOllama({ key, model, messages, send, tokens }) {
  const { address, think } = settings.ollama
  const used = { tokensIn: 0, tokensOut: 0 }
  const { answer, seconds } = await askOnce({
    ...{ address, send, headers: { authorization: `Bearer ${key}` } },
    body: { model, messages, stream: true, think, options: { temperature: 0, num_predict: tokens } },
    readLine(line) {
      const said = JSON.parse(line)
      if (said.error) return { end: TROUBLE }
      const text = String(said.message?.content ?? '')
      if (!said.done) return { text }
      used.tokensIn = Number(said.prompt_eval_count) || 0
      used.tokensOut = Number(said.eval_count) || 0
      return { text, end: endedBy(said.done_reason) }
    },
  })
  return { ...answer, ...used, seconds }
}
