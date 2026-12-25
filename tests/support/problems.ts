import { expect } from 'vitest'

/** The standard words for each status (RFC 9110). */
const TITLES = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  410: 'Gone',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  503: 'Service Unavailable',
}
type Status = keyof typeof TITLES

/** A refusal in full, as RFC 9457 writes them. */
export const problem = (status: Status, code: string, more: { people?: string[] } = {}) => ({
  type: 'about:blank',
  title: TITLES[status],
  status,
  code,
  ...more,
})

/** That this is all that was said. */
export async function expectProblem(response: Response, ...expected: Parameters<typeof problem>): Promise<void> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null)
  expect([response.status, response.headers.get('content-type')?.split(';')[0], body]).toEqual([
    expected[0],
    'application/problem+json',
    problem(...expected),
  ])
}
