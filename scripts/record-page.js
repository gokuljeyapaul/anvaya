// Has Sarvam read the page behind a private link aloud, once for each language. It says the price first, and pays only
// after a typed "yes". See web/src/copy/answer-page/TO_CHECK.md.
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { runnerImport } from 'vite'

const { module } = await runnerImport(join(import.meta.dirname, 'page-aloud/main.ts'), {
  configFile: false,
  logLevel: 'error',
})

async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await terminal.question(question)
  } finally {
    terminal.close()
  }
}

process.exitCode = await module.recordPage({
  folder: join(import.meta.dirname, '../web/src/copy/answer-page'),
  settings: process.env,
  say: (line) => process.stdout.write(`${line}\n`),
  ask: process.stdin.isTTY ? ask : null,
  send: fetch,
})
