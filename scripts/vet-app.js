// Has Sarvam read what was translated, each pair once. It says the price first, and pays only after a typed "yes":
// npm run vet-app -- ta-IN [web-grey] [--only-doubtful]. See docs/INTERNATIONAL.md.
import { parseArgs } from 'node:util'
import { needsOf } from './app-words/designs.js'

const options = { 'only-doubtful': { type: 'boolean' } }
const { values, positionals } = parseArgs({ allowPositionals: true, options })
const needs = await needsOf(positionals, 'scripts/app-words/vet.ts')
if (needs) {
  const { vetApp } = needs.module
  process.exitCode = await vetApp({ ...needs.given, onlyDoubtful: values['only-doubtful'] === true })
} else process.exitCode = 1
