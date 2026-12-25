import { INVITATION_HEADER, LINK_HEADER } from '@anvaya/shared'
import { parse } from 'hono/utils/cookie'

/** Browsers accept a __Host- cookie only over HTTPS, and never share it with another host. */
export const SESSION_COOKIE = '__Host-session'

export function sessionTokenFrom(request: Request): string | null {
  return parse(request.headers.get('cookie') ?? '', SESSION_COOKIE)[SESSION_COOKIE] ?? null
}

/** Sent by the answering page. Present only when someone opened a private link. */
export function linkTokenFrom(request: Request): string | null {
  return request.headers.get(LINK_HEADER)
}

/** Sent by the page that an invitation opens. */
export function invitationTokenFrom(request: Request): string | null {
  return request.headers.get(INVITATION_HEADER)
}
