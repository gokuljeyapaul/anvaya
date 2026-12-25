import process from 'node:process'
import { say, stop } from './cloudflare.js'
import { projectIn } from './supabase-project.js'

/**
 * Whoever may open an account at Supabase directly can take the email of somebody who isn't here yet, and goes past all
 * our limits. So nothing is set up before that is closed. Prints yes or no.
 */
const PATIENCE_MS = 60_000
const { SUPABASE_SECRET_KEY = '', SUPABASE_URL = '' } = process.env

const { status, settings } = await askSupabase(projectIn(SUPABASE_URL))
if (status === 401 || status === 403) stop("Supabase didn't accept SUPABASE_SECRET_KEY. Copy it again.")
if (status !== 200) stop("Supabase didn't answer as it should. Is the project running? Then run this again.")

const isClosed = settings?.disable_signup === true
say(`Only Anvaya can open accounts at Supabase: ${isClosed ? 'yes' : 'no'}`)
if (!isClosed) stop('At Supabase, under Authentication, turn off "Allow new users to sign up", and run this again.')

async function askSupabase(/** @type {string} */ project) {
  try {
    const answer = await fetch(`https://${project}.supabase.co/auth/v1/settings`, {
      headers: { apikey: SUPABASE_SECRET_KEY.trim() },
      redirect: 'error',
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
    return { status: answer.status, settings: answer.ok ? await answer.json() : null }
  } catch {
    return { status: 0, settings: null }
  }
}
