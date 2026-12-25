import { expect, it, vi } from 'vitest'
import { WEB_ORIGIN } from '../support/api'
import { ARJUN, must } from '../support/people'
import { R2 } from '../support/r2'
import { deploysWorkers } from '../support/worker'

vi.setConfig({ testTimeout: 30_000 })

const deploy = deploysWorkers()
const YEAR = 365 * 24 * 60 * 60

/** What a browser is allowed, by kind: { 'script-src': ["'self'"] }. */
function rulesOf(response: Response): Record<string, string[]> {
  const policy = response.headers.get('content-security-policy') ?? ''
  const rules = policy.split(';').map((rule) => rule.trim().split(/\s+/))
  return Object.fromEntries(rules.map(([name = '', ...allowed]) => [name, allowed]))
}

it('pages may only run our own code, and reach only us and our storage', async () => {
  const live = await deploy()
  const rules = rulesOf(await live.visit('/answer'))
  const allows = (kind: string) => rules[kind] ?? rules['default-src'] ?? ['anything']

  expect(allows('script-src')).toEqual(["'self'"])
  for (const kind of ['object-src', 'frame-src']) expect(allows(kind), kind).toEqual(["'none'"])
  // These don't follow default-src, so each must be said.
  expect(rules['frame-ancestors']).toEqual(["'none'"])
  expect(rules['base-uri']?.join()).toMatch(/^'(?:none|self)'$/)
  expect(rules['form-action']?.join()).toMatch(/^'(?:none|self)'$/)

  // Recordings go straight to storage and are played from it. Before that they are played from the phone itself.
  const storage = new URL(R2.endpoint).host
  const names = (kind: string) => allows(kind).map((one) => one.replace(/^https:\/\//, ''))
  for (const kind of ['connect-src', 'media-src', 'img-src']) {
    expect(names(kind), kind).toContain("'self'")
    expect(names(kind).filter((one) => one.endsWith(storage))).toHaveLength(1)
  }
  for (const kind of ['media-src', 'img-src']) expect(allows(kind), kind).toContain('blob:')

  const everything = Object.values(rules).flat()
  for (const open of ['*', 'https:', 'http:', "'unsafe-inline'", "'unsafe-eval'"]) {
    expect(everything, open).not.toContain(open)
  }
  // A star may only stand for our own bucket's name in front of our own account.
  for (const one of everything.filter((some) => some.includes('*'))) expect(one).toBe(`https://*.${storage}`)
})

it('every answer, good or bad, tells browsers to be careful', async () => {
  const live = await deploy()
  const answers = {
    page: await live.visit('/'),
    code: await live.visit('/assets/index-B7x2.js'),
    api: await live.visit('/api/health'),
    nothing: await live.visit('/api/nothing-here'),
    refused: await live.visit('/api/v1/me'),
    signUp: await live.visit('/api/v1/accounts', { method: 'POST' }),
  }
  for (const [name, { headers }] of Object.entries(answers)) {
    const [, age] = /max-age=(\d+)/.exec(headers.get('strict-transport-security') ?? '') ?? []
    expect(Number(age), name).toBeGreaterThanOrEqual(YEAR)
    expect(headers.get('referrer-policy'), name).toBe('no-referrer')
    expect(headers.get('x-content-type-options'), name).toBe('nosniff')
    expect(headers.get('x-frame-options'), name).toBe('DENY')
    // Nothing of a family's is for search engines or other websites.
    expect(headers.get('access-control-allow-origin'), name).toBeNull()
  }
})

it('nothing private is ever kept by a browser or on the way, and a new release arrives at once', async () => {
  const live = await deploy()
  const signedUp = live.browser()
  must(await signedUp('signUp', ARJUN))
  const cache = async (path: string, init?: RequestInit) =>
    (await live.visit(path, init)).headers.get('cache-control') ?? ''
  for (const path of ['/api/v1/me', '/api/health', '/api/nothing-here'])
    expect(await cache(path), path).toBe('no-store')
  expect(await cache('/api/callbacks/speech', { method: 'POST', body: '{}' })).toBe('no-store')

  // The page names the code of its release, so it is asked for each time. The code itself never changes.
  for (const page of ['/', '/join', '/answer']) expect(await cache(page), page).toMatch(/no-cache|no-store/)
  expect(await cache('/assets/index-B7x2.js')).toMatch(/max-age=31536000.*immutable/)
})

it('the session belongs to our exact address, and to no neighbour on the same domain', async () => {
  const live = await deploy()
  const answer = await live.visit('/api/v1/accounts', {
    method: 'POST',
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify(ARJUN),
  })
  expect(answer.status).toBe(201)
  const cookies = answer.headers.getSetCookie()
  expect(cookies.map((one) => one.split('=')[0])).toEqual(['__Host-session', '__Host-phone'])
  for (const cookie of cookies) {
    expect(cookie).toMatch(/; Path=\/(?:;|$)/)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax']) expect(cookie).toContain(part)
    expect(cookie).not.toMatch(/domain/i)
  }
})

it('without encryption nothing is shown, only the way to the encrypted address', async () => {
  const live = await deploy()
  for (const path of ['/', '/api/health']) {
    const answer = await live.visit(`http://${new URL(WEB_ORIGIN).host}${path}`, { redirect: 'manual' })
    expect(answer.status).toBeGreaterThanOrEqual(301)
    expect(answer.status).toBeLessThanOrEqual(308)
    expect(answer.headers.get('location')).toBe(`${WEB_ORIGIN}${path}`)
  }
  expect(live.pages).toEqual([])
})
