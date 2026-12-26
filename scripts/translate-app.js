// Has the words of the app translated into one language, once and ahead of time, by two free AIs of which one reads what
// the other wrote: npm run translate-app -- ta-IN [web-grey]. With --sarvam it costs money: it says the price first, and
// pays only after a typed "yes". See docs/INTERNATIONAL.md.
import { parseArgs } from 'node:util'
import { needsOf } from './app-words/designs.js'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { sarvam: { type: 'boolean' } } })
const needs = await needsOf(positionals)
if (needs) {
  const { translateApp } = needs.module
  process.exitCode = await translateApp({ ...needs.given, by: values.sarvam ? 'sarvam' : 'free' })
} else process.exitCode = 1
