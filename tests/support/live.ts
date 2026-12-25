import { WEB_ORIGIN } from './api'
import { R2_SETTINGS } from './r2'
import { SECRETS } from './sarvam'
import { SUPABASE_SETTINGS } from './supabase'

/** Made up. As long as the real one must be: 32 random bytes, written in base64. */
export const LINK_SECRET = Buffer.from('tamarind-rice-on-a-banana-leaf-7').toString('base64')

const { R2_BUCKET, ...R2_KEYS } = R2_SETTINGS
/** What must never be seen by anyone, or written down where people can read it. */
export const LIVE_SECRETS = {
  ...SUPABASE_SETTINGS,
  ...R2_KEYS,
  SARVAM_API_KEY: SECRETS.SARVAM_API_KEY,
  SARVAM_CALLBACK_TOKEN: SECRETS.SARVAM_CALLBACK_TOKEN,
  LINK_SECRET,
}
/** Everything the live app is told, but for its database, which Cloudflare hands over in its own way. */
export const LIVE_SETTINGS = {
  APP_ENV: 'live',
  DATABASE: 'supabase',
  FILES: 'r2',
  SIGN_IN: 'supabase',
  EMAIL: 'off',
  AI: 'sarvam',
  AI_PAGES: 'off',
  WEB_ORIGIN,
  R2_BUCKET,
  ...LIVE_SECRETS,
}
