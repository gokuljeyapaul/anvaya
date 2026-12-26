// Loaded before a script of ours: Ollama and Token Factory then say what lies in OLLAMA_SAYS, and nothing leaves this machine.
const { appendFileSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const process = require('node:process')

const folder = process.env.OLLAMA_SAYS ?? ''
const { fetch: real, Response } = globalThis
let asked = 0

globalThis.fetch = (url, init) => {
  if (!String(url).startsWith('https://')) return real(url, init)
  if (String(url).endsWith('/v2/models')) return Promise.resolve(new Response(readFileSync(join(folder, 'prices'))))
  asked += 1
  appendFileSync(join(folder, 'asked'), `${String(url)}\n${JSON.stringify(init.headers)}\n${init.body}\n`)
  const message = { content: readFileSync(join(folder, `answer-${String(asked)}`), 'utf8') }
  if (String(url).includes('sarvam')) {
    const usage = { prompt_tokens: 30_000, completion_tokens: 19_000, total_tokens: 49_000 }
    const said = [{ choices: [{ delta: message, finish_reason: 'stop' }] }, { choices: [], usage }]
    const lines = [...said.map((one) => JSON.stringify(one)), '[DONE]'].map((one) => `data: ${one}\n\n`)
    return Promise.resolve(new Response(lines.join('')))
  }
  return Promise.resolve(new Response(`${JSON.stringify({ message, done: true, done_reason: 'stop' })}\n`))
}
