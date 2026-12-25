import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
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
  const cookies = new Map<string, string>()
  const cookie = () => [...cookies.values()].join('; ')
  const withCookies: typeof fetch = async (url, init) => {
    const request = new Request(url, init)
    request.headers.set('origin', origin)
    if (cookies.size > 0) request.headers.set('cookie', cookie())
    const response = await send(request)
    for (const set of response.headers.getSetCookie()) {
      const [pair = ''] = set.split(';')
      const [name = ''] = pair.split('=')
      if (set.includes('Max-Age=0')) cookies.delete(name)
      else cookies.set(name, pair)
    }
    return response
  }
  const linkToken = linkUrl === undefined ? '' : linkTokenIn(linkUrl)
  const options = { baseUrl, linkToken, fetch: withCookies }
  const call = createClient(options)
  holders.set(call, (invitationToken) => createClient({ ...options, invitationToken }))
  return { call, cookie }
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
