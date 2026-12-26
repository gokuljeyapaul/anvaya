import { neededAddress } from '../choices'
import type { Settings } from '../choices'

const YEAR = 365 * 24 * 60 * 60

/** Recordings go straight to storage and are played from it, so a page may reach that too. */
export function policyIn(settings: Settings): string {
  const storage = new URL(neededAddress(settings, 'R2_ENDPOINT', 'https')).origin
  // Not every browser takes a WebSocket to our own address for "self".
  const lines = `wss://${new URL(neededAddress(settings, 'WEB_ORIGIN', 'https')).host}`
  const rules = {
    'default-src': "'self'",
    'connect-src': `'self' ${lines} ${storage}`,
    'media-src': `'self' blob: ${storage}`,
    'img-src': `'self' blob: ${storage}`,
    'object-src': "'none'",
    'frame-src': "'none'",
    'frame-ancestors': "'none'",
    'base-uri': "'none'",
    'form-action': "'self'",
  }
  return Object.entries(rules)
    .map(([kind, allowed]) => `${kind} ${allowed}`)
    .join('; ')
}

/** The same answer, telling browsers to be careful with it. */
export function careful(answer: Response, more: Record<string, string>): Response {
  const headers = new Headers(answer.headers)
  const all = {
    'strict-transport-security': `max-age=${String(2 * YEAR)}`,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    ...more,
  }
  for (const [name, value] of Object.entries(all)) headers.set(name, value)
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers })
}

/** The page names the code of its release, so it is asked for each time. That code never changes. */
export function howLongToKeep(path: string, answer: Response): string {
  const isPage = (answer.headers.get('content-type') ?? 'text/html').startsWith('text/html')
  // A file that is gone is answered with the page, which must not be kept in its place.
  const isCode = path.startsWith('/assets/') && answer.status === 200 && !isPage
  return isCode ? `public, max-age=${String(YEAR)}, immutable` : 'no-cache'
}
