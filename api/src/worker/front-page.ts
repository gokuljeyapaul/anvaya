import type { Settings } from '../choices'
import type { Env } from './settings'

/** Where a release keeps the teaser. scripts/prepare-release.js puts it there, with its own rules for the browser. */
const TEASER = '/teaser'
const ITS_OWN_ADDRESS = /^\/teaser(?:\.html|\/)?$/

/** Something of the website. `policy` is only there when it has one of its own. */
export async function pageAt(
  request: Request,
  url: URL,
  { FRONT_PAGE }: Settings,
  assets: Env['ASSETS'],
): Promise<{ page: Response; policy: string | null }> {
  const isItsOwn = ITS_OWN_ADDRESS.test(url.pathname)
  if (FRONT_PAGE === 'teaser' ? url.pathname === '/' : isItsOwn) {
    const page = await assets.fetch(insteadAt(TEASER, request, url))
    return { page, policy: page.headers.get('content-security-policy') }
  }
  // While it is in front, its own address is like any other that isn't there.
  const page = await assets.fetch(isItsOwn ? insteadAt('/', request, url) : request)
  return { page, policy: null }
}

function insteadAt(pathname: string, request: Request, url: URL): Request {
  const there = new URL(url)
  there.pathname = pathname
  return new Request(there, request)
}
