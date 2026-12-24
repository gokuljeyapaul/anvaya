import { parse } from 'hono/utils/cookie'

/** Browsers accept a __Host- cookie only over HTTPS, and never share it with another host. */
export const SESSION_COOKIE = '__Host-session'

export function sessionTokenFrom(request: Request): string | null {
  return parse(request.headers.get('cookie') ?? '', SESSION_COOKIE)[SESSION_COOKIE] ?? null
}
