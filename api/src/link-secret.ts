import { settingOr, WrongSetting } from './choices'
import type { Settings } from './choices'

const NAME = 'LINK_SECRET'
const LEAST_BYTES = 32

/**
 * What links and the counting of guesses are made with. Whoever knew it could open every invitation. On a computer of
 * ours, a new one each time it starts is enough. The Worker asks for one that was saved.
 */
export function linkSecretIn(settings: Settings): string {
  const value = settingOr(settings, NAME, '')
  if (value === '') return newSecret()
  const bytes = Buffer.from(value, 'base64')
  // Written back the same only if it really is base64, and not a sentence somebody thought of.
  if (bytes.length >= LEAST_BYTES && bytes.toString('base64') === value) return value
  const problem = 'must be at least 32 random bytes in base64. This makes one: openssl rand -base64 32'
  throw new WrongSetting(NAME, '', problem, `${NAME} ${problem}`)
}

const newSecret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(LEAST_BYTES))).toString('base64')
