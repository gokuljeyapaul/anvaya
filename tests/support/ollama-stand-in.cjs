// Loaded before a script of ours: Ollama then says what lies in OLLAMA_SAYS, and nothing leaves this machine.
const { appendFileSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const process = require('node:process')

const folder = process.env.OLLAMA_SAYS ?? ''
const { fetch: real, Response } = globalThis
let asked = 0

globalThis.fetch = (url, init) => {
  if (!String(url).startsWith('https://')) return real(url, init)
  asked += 1
  appendFileSync(join(folder, 'asked'), `${String(url)}\n${init.headers.authorization}\n${init.body}\n`)
  const message = { content: readFileSync(join(folder, `answer-${String(asked)}`), 'utf8') }
  return Promise.resolve(new Response(`${JSON.stringify({ message, done: true, done_reason: 'stop' })}\n`))
}
