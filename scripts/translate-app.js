// Has Sarvam translate the words of the app into one language, once and ahead of time. It says the price first, and pays
// only after a typed "yes": npm run translate-app -- ta-IN [web-grey]. See docs/INTERNATIONAL.md.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { runnerImport } from 'vite'

const [language, design = 'web'] = process.argv.slice(2)
const folder = join(import.meta.dirname, '..', design, 'src/copy')

async function read(path) {
  const { module } = await runnerImport(path, { configFile: false, logLevel: 'error' })
  return module
}

async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await terminal.question(question)
  } finally {
    terminal.close()
  }
}

if (!/^web(?:-[a-z]+)*$/u.test(design) || !existsSync(join(folder, 'en.ts'))) {
  process.stdout.write(`There is no design called ${design}.\n`)
  process.exitCode = 1
} else {
  const { translateApp } = await read(join(import.meta.dirname, 'app-words/main.ts'))
  const { en, about = {} } = await read(join(folder, 'en.ts'))
  process.exitCode = await translateApp({
    ...{ folder, en, about, language, settings: process.env, send: fetch },
    say: (line) => process.stdout.write(`${line}\n`),
    ask: process.stdin.isTTY ? ask : null,
  })
}
