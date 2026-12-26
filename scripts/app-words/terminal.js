import { createInterface } from 'node:readline/promises'

/** @param {string} line */
export const say = (line) => void process.stdout.write(`${line}\n`)

async function answer(/** @type {string} */ question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await terminal.question(question)
  } finally {
    terminal.close()
  }
}
/** Null when nobody sits there. */
export const ask = process.stdin.isTTY ? answer : null
export const today = new Date().toISOString().slice(0, 10)
