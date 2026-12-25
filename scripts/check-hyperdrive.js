import { readFileSync } from 'node:fs'

/** Reads what `wrangler hyperdrive get` says, and says only what is wrong: the rest names our database. */
const text = readFileSync(0, 'utf8')
const wrong = whatIsWrong(settingsIn(text))
if (wrong.length > 0) {
  process.stdout.write(`Hyperdrive isn't safe to use yet:\n${wrong.map((one) => `- ${one}\n`).join('')}`)
  process.exitCode = 1
}

/** Wrangler prints its own name first. */
function settingsIn(/** @type {string} */ said) {
  try {
    return JSON.parse(said.slice(said.indexOf('{')))
  } catch {
    return null
  }
}

function whatIsWrong(/** @type {any} */ settings) {
  if (settings === null) return ['its settings could not be read']
  const wrong = []
  if (settings.caching?.disabled !== true) wrong.push('it remembers answers: switch caching off')
  if (settings.mtls?.sslmode !== 'verify-full' || !settings.mtls.ca_certificate_id) {
    wrong.push("it doesn't check whom it talks to: give it Supabase's certificate, with verify-full")
  }
  return wrong
}
