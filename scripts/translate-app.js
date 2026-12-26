// Has Sarvam translate the words of the app into one language, once and ahead of time. It says the price first, and pays
// only after a typed "yes": npm run translate-app -- ta-IN [web-grey]. See docs/INTERNATIONAL.md.
import { createInterface } from 'node:readline/promises'
import { copyOf, names, read } from './app-words/designs.js'

const [language, design = 'web'] = process.argv.slice(2)

async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await terminal.question(question)
  } finally {
    terminal.close()
  }
}

if (!names().includes(design)) {
  process.stdout.write(`There is no design called ${design}.\n`)
  process.exitCode = 1
} else {
  const { translateApp } = await read('scripts/app-words/main.ts')
  const { en, about = {} } = await read(`${design}/src/copy/en.ts`)
  process.exitCode = await translateApp({
    folder: copyOf(design),
    others: names()
      .filter((name) => name !== design)
      .map(copyOf),
    ...{ en, about, language, settings: process.env, send: fetch },
    say: (line) => process.stdout.write(`${line}\n`),
    ask: process.stdin.isTTY ? ask : null,
  })
}
