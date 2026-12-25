import { AsyncLocalStorage } from 'node:async_hooks'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { LINK_LASTS_S } from '../link-times'
import type { TemporaryLink } from '../ports'

export const FILES_AT = '/files/'

export interface Pass {
  path: string
  may: 'upload' | 'play'
  contentType: string
  /** Null for playing. */
  bytes: number | null
}

/** The address the current request came to. Links start with it too, so they also work through the website's proxy. */
export const askedAt = new AsyncLocalStorage<string>()

/** Links to one file, for one purpose, for a while. They also end when the server stops. */
export function createLinks() {
  const key = randomBytes(32)
  const sign = (pass: string) => createHmac('sha256', key).update(pass).digest('base64url')

  return {
    make(pass: Pass): TemporaryLink {
      const until = Date.now() + LINK_LASTS_S[pass.may === 'upload' ? 'toSend' : 'toPlay'] * 1000
      const written = Buffer.from(JSON.stringify({ ...pass, until })).toString('base64url')
      const origin = askedAt.getStore() ?? 'http://localhost'
      return { url: `${origin}${FILES_AT}${written}.${sign(written)}`, expiresAt: new Date(until).toISOString() }
    },

    /** Null when we didn't make it, or its time is over. */
    read(token: string): Pass | null {
      const [written = '', ...rest] = token.split('.')
      const [given, right] = [Buffer.from(rest.join('.')), Buffer.from(sign(written))]
      if (given.length !== right.length || !timingSafeEqual(given, right)) return null
      const pass = JSON.parse(Buffer.from(written, 'base64url').toString()) as Pass & { until: number }
      return pass.until > Date.now() ? pass : null
    },
  }
}
