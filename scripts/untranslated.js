// Says what a change to the screens leaves to translate and to read, for the summary of a pull request. It only looks:
// it has no key, asks nobody, and never fails. npm run untranslated [-- --summary file]
import { appendFileSync } from 'node:fs'
import { designs, read } from './app-words/designs.js'

const at = process.argv.indexOf('--summary')

try {
  const { summaryOf } = await read('scripts/app-words/delta.ts')
  const text = summaryOf(await designs())
  if (at > 0) appendFileSync(process.argv[at + 1], text)
  else process.stdout.write(text || 'No design has another language yet.\n')
} catch (error) {
  process.stdout.write(`What is left to translate can't be said: ${String(error)}\n`)
}
