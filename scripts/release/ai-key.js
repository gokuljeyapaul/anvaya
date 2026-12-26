import process from 'node:process'
import { say, stop } from '../cloudflare.js'

/**
 * Whether Sarvam takes our key, before anything goes live with it. It asks for something that isn't there, so it costs
 * nothing. Only a clear refusal stops it: a limit, or no answer at all, says nothing about the key.
 */
const NOTHING = 'https://api.sarvam.ai/v2/dictate/jobs/00000000-0000-4000-8000-000000000000'
const PATIENCE_MS = 30_000

const status = await fetch(NOTHING, {
  headers: { 'api-subscription-key': process.env.SARVAM_API_KEY ?? '' },
  redirect: 'error',
  signal: AbortSignal.timeout(PATIENCE_MS),
}).then(
  (answer) => answer.status,
  () => 0,
)
if (status === 401 || status === 403)
  stop('Sarvam refused the key. Copy SARVAM_API_KEY again. Without it nobody could share anything.')
say(status === 0 ? 'Sarvam didn’t answer, which says nothing about the key.' : 'Sarvam didn’t refuse the key.')
