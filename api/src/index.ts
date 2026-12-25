import { answer, catchUp } from './worker'
import type { Env } from './worker/settings'
import type { Run } from './worker/run'

/** What Cloudflare runs. */
export default {
  fetch: answer,
  scheduled: (_event: unknown, env: Env, run: Run) => catchUp(env, run),
}
