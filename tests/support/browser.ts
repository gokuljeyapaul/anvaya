import { createClient } from '../../web/src/api/client'
import type { Call, ClientOptions } from '../../web/src/api/client'
import { WEB_ORIGIN } from './api'

/** The same browser, for whoever holds the invitation with this secret. */
const holders = new WeakMap<Call, (invitationToken: string) => Call>()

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
  const options = { baseUrl, linkToken, fetch: withCookies }
  const call = createClient(options)
  holders.set(call, (invitationToken) => createClient({ ...options, invitationToken } as ClientOptions))
  return { call, cookie: () => cookie }
}

export function holding(call: Call, invitationToken: string): Call {
  const holder = holders.get(call)
  if (!holder) throw new Error('This is not a browser of ours')
  return holder(invitationToken)
}

/** The token travels after "#", which browsers never send to a server. */
export function linkTokenIn(linkUrl: string): string {
  return new URL(linkUrl).hash.slice(1)
}
