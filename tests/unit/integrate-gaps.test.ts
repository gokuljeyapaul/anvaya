import { describe, expect, it } from 'vitest'
import { fingerprint, gapsIn, routeOf } from '../../scripts/integrate/gaps.js'
import { markerOf, planIssues } from '../../scripts/integrate/issues.js'

const ID = '0198f3a2-7c1d-7b11-9c57-3a5a1f0e9d11'
const at = { flow: 'ask', step: 4 }
const known = (method: string, path: string) => method === 'GET' && /^\/v1\/threads\/[^/]+$/.test(path)
const request = (more: object = {}) => ({ method: 'GET', path: `/v1/threads/${ID}`, status: 200, ...at, ...more })

describe('what the backend lacks', () => {
  it('is a request that fails with 5xx, or that the backend doesn’t know', () => {
    const requests = [
      request(),
      request({ status: 500 }),
      request({ status: 404, path: '/v1/moods/today' }),
      request({ status: 405, method: 'DELETE' }),
    ]
    expect(gapsIn({ requests, marks: [], isKnown: known })).toEqual([
      { kind: 'fails', method: 'GET', route: '/v1/threads/:id', status: 500, ...at },
      { kind: 'unknown', method: 'GET', route: '/v1/moods/today', status: 404, ...at },
      { kind: 'unknown', method: 'DELETE', route: '/v1/threads/:id', status: 405, ...at },
    ])
  })

  it('is not a refusal, nor a backend that isn’t there', () => {
    const requests = [401, 403, 404, 409, 413, 429, 0].map((status) => request({ status }))
    expect(gapsIn({ requests, marks: [], isKnown: known })).toEqual([])
  })

  it('is something a designer marked, and each only once', () => {
    const marks = [
      { words: 'How many  stories are left', ...at },
      { words: 'how many stories are left ', flow: 'ask', step: 5 },
    ]
    const requests = [request({ status: 500 }), request({ status: 503, step: 6 })]
    expect(gapsIn({ requests, marks, isKnown: known })).toHaveLength(2)
  })

  it('never carries an id or a secret in its address', () => {
    expect(routeOf(`/v1/circles/${ID}/threads?after=abc#x`)).toBe('/v1/circles/:id/threads')
    expect(routeOf('/v1/links/kX92hQpLz0aB7cD8eF1gH2iJ')).toBe('/v1/links/:id')
    expect(routeOf('/v1/posts/42')).toBe('/v1/posts/:id')
    expect(routeOf('/v1/passkey-proofs')).toBe('/v1/passkey-proofs')
  })
})

describe('the fingerprint', () => {
  const fails = { kind: 'fails', method: 'GET', route: '/v1/threads/:id', status: 500, ...at }
  it('is the same wherever and however it fails, and another for another gap', () => {
    expect(fingerprint({ ...fails, status: 502, flow: 'listen', step: 1 })).toBe(fingerprint(fails))
    expect(fingerprint({ ...fails, route: '/v1/threads' })).not.toBe(fingerprint(fails))
    expect(fingerprint({ ...fails, kind: 'unknown' })).not.toBe(fingerprint(fails))
    const mark = { kind: 'marked', words: 'A count of stories', ...at }
    expect(fingerprint({ ...mark, words: ' a COUNT of  stories' })).toBe(fingerprint(mark))
    expect(fingerprint(mark)).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe('the issues', () => {
  const gap = (n: number) => ({ kind: 'marked', words: `Thing number ${String(n)}`, ...at })
  const issue = (n: number, more: object = {}) => ({
    number: 100 + n,
    state: 'open',
    body: `x\n${markerOf(gap(n))}`,
    user: { login: 'github-actions[bot]', type: 'Bot' },
    ...more,
  })
  const whats = (gaps: ReturnType<typeof gap>[], issues: object[]) =>
    planIssues(gaps, issues).map(({ number, what }) => `${what} ${String(number)}`)

  it('are at most five new ones for each run', () => {
    const plan = whats([1, 2, 3, 4, 5, 6, 7].map(gap), [])
    expect(plan.filter((one) => one.startsWith('new'))).toHaveLength(5)
    expect(plan.filter((one) => one.startsWith('too many'))).toHaveLength(2)
  })

  it('are found again and only updated, and don’t count as new', () => {
    const plan = whats([1, 2, 3, 4, 5, 6].map(gap), [issue(1)])
    expect(plan[0]).toBe('open 101')
    expect(plan.filter((one) => one.startsWith('new'))).toHaveLength(5)
  })

  it('stay closed when the owners closed them', () => {
    expect(whats([gap(1)], [issue(1, { state: 'closed' })])).toEqual(['closed 101'])
    expect(whats([gap(1)], [issue(1, { state: 'closed' }), issue(1, { number: 150 })])).toEqual(['open 150'])
  })

  it('can’t be claimed by an issue that somebody else wrote', () => {
    const user = { login: 'stranger', type: 'User' }
    expect(whats([gap(1)], [issue(1, { user, state: 'closed' })])).toEqual(['new null'])
    expect(whats([gap(1)], [issue(1, { body: null })])).toEqual(['new null'])
  })
})
