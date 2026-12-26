import { INVITATION_HEADER, LINK_HEADER } from '@anvaya/shared'
import { parse } from 'hono/utils/cookie'

/** Browsers accept a __Host- cookie only over HTTPS, and never share it with another host. */
export const SESSION_COOKIE = '__Host-session'

/** For minutes, after a fresh proof. Apart from the other one, so that neither does its work. */
export const ADMIN_COOKIE = '__Host-admin'

/** What a phone keeps after somebody came in on it with a password. It opens nothing. */
export const PHONE_COOKIE = '__Host-phone'

export function phoneFrom(request: Request): string | null {
  return parse(request.headers.get('cookie') ?? '', PHONE_COOKIE)[PHONE_COOKIE] ?? null
}

export function adminTokenFrom(request: Request): string | null {
  return parse(request.headers.get('cookie') ?? '', ADMIN_COOKIE)[ADMIN_COOKIE] ?? null
}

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
