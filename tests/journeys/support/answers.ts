import { ERROR_CONTENT_TYPE, ErrorBody } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect } from 'vitest'

/** What docs/API.md promises of every answer, whoever asked and whatever for. */
export async function expectSound(endpoint: Endpoint, asked: string, answer: Response): Promise<void> {
  const about = `${endpoint.method} ${endpoint.path}`
  const { status, headers } = answer
  const text = await answer.text()
  expect(headers.get('cache-control'), `cache-control of ${about}`).toBe('no-store')
  for (const cookie of headers.getSetCookie()) {
    expect(cookie, `a cookie of ${about}`).toMatch(/^__Host-/)
    for (const word of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookie, about).toContain(word)
  }
  if (!answer.ok) {
    expect(headers.get('content-type'), `the type of a refusal of ${about}`).toBe(ERROR_CONTENT_TYPE)
    expect(ErrorBody.parse(JSON.parse(text)).status, `the status in a refusal of ${about}`).toBe(status)
    expect(headers.has('www-authenticate'), `the way in named by ${about}`).toBe(status === 401)
    return
  }

  expect(endpoint.statuses, `the status of ${about}`).toContain(status)
  if (status === 204) {
    expect(text, `the body of ${about}`).toBe('')
    return
  }
  expect(headers.get('content-type'), `the type of ${about}`).toContain('application/json')
  if (status === 200 || !endpoint.made) return
  const at = new URL(headers.get('location') ?? '', asked).pathname
  expect(at, `where ${about} says the new one is`).toMatch(shapeOf(endpoint.made.at))
  const [id] = /[\da-f-]{36}$/.exec(at) ?? []
  if (id !== undefined) expect(text, `the id of what ${about} made`).toContain(id)
}

const shapeOf = (path: string) => new RegExp(`/v1${path.replace(/:\w+/, '[\\da-f-]{36}')}$`)
