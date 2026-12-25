import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import { WEB_ORIGIN } from './api'

/** The real web client, with a browser's cookies and origin. */
export function openBrowser({
  send,
  baseUrl = 'https://api.anvaya.test',
  origin = WEB_ORIGIN,
  linkUrl,
}: {
  send: (request: Request) => Response | Promise<Response>
  baseUrl?: string
  origin?: string
  linkUrl?: string | undefined
}): { call: Call; cookie: () => string } {
  let cookie = ''
  const withCookies: typeof fetch = async (url, init) => {
    const request = new Request(url, init)
    request.headers.set('origin', origin)
    if (cookie) request.headers.set('cookie', cookie)
    const response = await send(request)
    const set = response.headers.get('set-cookie')
    if (set !== null) cookie = set.includes('Max-Age=0') ? '' : (set.split(';')[0] ?? '')
    return response
  }
  const linkToken = linkUrl === undefined ? '' : linkTokenIn(linkUrl)
  return { call: createClient({ baseUrl, linkToken, fetch: withCookies }), cookie: () => cookie }
}

/** The token travels after "#", which browsers never send to a server. */
export function linkTokenIn(linkUrl: string): string {
  return new URL(linkUrl).hash.slice(1)
}
