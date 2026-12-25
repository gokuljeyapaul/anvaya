import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import { WEB_ORIGIN } from './api'

const SESSION = '__Host-session'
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
}): { call: Call; cookie: () => string; cookies: () => string } {
  const jar = new Map<string, string>()
  const cookies = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
  const withCookies: typeof fetch = async (url, init) => {
    const request = new Request(url, init)
    request.headers.set('origin', origin)
    if (jar.size > 0) request.headers.set('cookie', cookies())
    const response = await send(request)
    for (const set of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(set) ?? []
      if (set.includes('Max-Age=0')) jar.delete(name)
      else jar.set(name, value)
    }
    return response
  }
  const linkToken = linkUrl === undefined ? '' : linkTokenIn(linkUrl)
  const options = { baseUrl, linkToken, fetch: withCookies }
  const call = createClient(options)
  holders.set(call, (invitationToken) => createClient({ ...options, invitationToken }))
  const session = () => jar.get(SESSION)
  return { call, cookies, cookie: () => (session() === undefined ? '' : `${SESSION}=${session() ?? ''}`) }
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
