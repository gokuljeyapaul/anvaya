import { errorBody, ERROR_CONTENT_TYPE } from '@anvaya/shared'
import { isOpenLine } from '../integrations/cloudflare'
import { pageAt } from './front-page'
import { careful, howLongToKeep, policyIn } from './headers'
import { report } from './log'
import { withAnvaya } from './run'
import type { Run } from './run'
import { liveSettings } from './settings'
import type { Env } from './settings'

const API = '/api'
const SHORT = '/anvaya'

/** One request: for the API, for the website, or at an address that only leads here. */
export async function answer(request: Request, env: Env, run: Run): Promise<Response> {
  try {
    const settings = liveSettings(env)
    const { WEB_ORIGIN: origin } = settings
    const url = new URL(request.url)
    if (url.host !== new URL(origin).host) return elsewhere(url, origin)
    if (url.protocol !== 'https:') return to(origin + url.pathname + url.search, 301)

    const ours = policyIn(settings)
    if (isUnder(API, url.pathname)) {
      const said = await withAnvaya(env, run, async ({ app }) => app.fetch(withoutPrefix(request, url)))
      if (isOpenLine(said)) return said
      return careful(said, { 'content-security-policy': ours, 'cache-control': 'no-store' })
    }
    const { page, policy } = await pageAt(request, url, settings, env.ASSETS)
    const kept = howLongToKeep(url.pathname, page)
    return careful(page, { 'content-security-policy': policy ?? ours, 'cache-control': kept })
  } catch (error) {
    report(error)
    return careful(notRight(), { 'cache-control': 'no-store' })
  }
}

/** Every minute. An error is only written down: Cloudflare's own report would repeat whatever it says. */
export async function catchUp(env: Env, run: Run): Promise<void> {
  try {
    await withAnvaya(env, run, ({ tick }) => tick())
  } catch (error) {
    report(error)
  }
}

function notRight(): Response {
  const body = errorBody('internal')
  return Response.json(body, { status: body.status, headers: { 'content-type': ERROR_CONTENT_TYPE } })
}

const isUnder = (place: string, path: string) => path === place || path.startsWith(`${place}/`)

/** The API doesn't know that it lives below an address of its own. */
function withoutPrefix(request: Request, url: URL): Request {
  const inside = new URL(url)
  inside.pathname = url.pathname.slice(API.length)
  return new Request(inside, request)
}

/** The rest of that domain belongs to other things, so nothing is said for it here. */
function elsewhere({ pathname }: URL, origin: string): Response {
  // The "#" stops browsers from carrying a private token along that followed one of its own.
  return isUnder(SHORT, pathname) ? to(`${origin}/#`, 302) : new Response(null, { status: 404 })
}

const to = (location: string, status: 301 | 302) => new Response(null, { status, headers: { location } })
