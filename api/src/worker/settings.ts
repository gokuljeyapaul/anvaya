import { neededAddress, WrongSetting } from '../choices'
import type { Settings } from '../choices'

/** What Cloudflare hands the Worker: settings and secrets as text, and two things to call. */
export interface Env {
  HYPERDRIVE?: unknown
  ASSETS: { fetch: (request: Request) => Promise<Response> }
  [name: string]: unknown
}

/** A Worker is only ever the live app, so forgetting to say so must not let it pretend. */
export function liveSettings(env: Env): Settings & { WEB_ORIGIN: string } {
  const settings: Settings = Object.fromEntries(
    Object.entries(env).filter((one): one is [string, string] => typeof one[1] === 'string'),
  )
  if (settings.APP_ENV !== 'live') throw new WrongSetting('APP_ENV', '', 'must be "live" in the Worker.')
  const WEB_ORIGIN = originIn(settings)
  return { ...settings, WEB_ORIGIN, SARVAM_CALLBACK_URL: `${WEB_ORIGIN}/api/callbacks/speech` }
}

function originIn(settings: Settings): string {
  const value = neededAddress(settings, 'WEB_ORIGIN', 'https')
  if (new URL(value).origin === value) return value
  throw new WrongSetting('WEB_ORIGIN', '', 'must be only "https:" and a name, with nothing after it.')
}
