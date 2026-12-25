import process from 'node:process'
import { ourHyperdrives, say } from './cloudflare.js'
import { APP_LOGIN } from './set-up-login.js'

/** Looks at our connection to the database, and says only what is wrong: the rest names our database. */
const wrong = whatIsWrong(await ourHyperdrives())
if (wrong.length > 0) {
  say(`Hyperdrive isn't safe to use yet:\n${wrong.map((one) => `- ${one}`).join('\n')}`)
  process.exitCode = 1
} else {
  say('Hyperdrive is safe to use: yes')
}

function whatIsWrong(/** @type {any[] | null} */ found) {
  if (found === null) return ['its settings could not be read']
  const [settings, ...others] = found
  if (settings === undefined) return ['there is none called anvaya: run the workflow "Set up" first']
  if (others.length > 0) return ['there is more than one called anvaya: delete all but one, and run "Set up" again']
  const wrong = []
  if (settings.origin?.user?.split('.')[0] !== APP_LOGIN) {
    wrong.push('it signs in as somebody who may do more than the app needs: run "Set up" again')
  }
  if (settings.caching?.disabled !== true) wrong.push('it remembers answers: switch caching off')
  if (settings.mtls?.sslmode !== 'verify-full' || !settings.mtls.ca_certificate_id) {
    wrong.push("it doesn't check whom it talks to: give it Supabase's certificate, with verify-full")
  }
  return wrong
}
