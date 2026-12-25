import { needed, settingOr, WrongSetting } from './choices'
import type { Settings } from './choices'

const NAME = 'LINK_SECRET'
const LEAST_BYTES = 32

/** What links and the counting of guesses are made with. Whoever knew it could open every invitation. */
export function linkSecretIn(settings: Settings): string {
  const value = needed(settings, NAME)
  const bytes = Buffer.from(value, 'base64')
  // Written back the same only if it really is base64, and not a sentence somebody thought of.
  if (bytes.length >= LEAST_BYTES && bytes.toString('base64') === value) return value
  const problem = 'must be at least 32 random bytes in base64. This makes one: openssl rand -base64 32'
  throw new WrongSetting(NAME, '', problem, `${NAME} ${problem}`)
}

/** While building, a new one each time it starts is enough. */
export const linkSecretOrNew = (settings: Settings): string =>
  settingOr(settings, NAME, '') === ''
    ? Buffer.from(crypto.getRandomValues(new Uint8Array(LEAST_BYTES))).toString('base64')
    : linkSecretIn(settings)
