import type { ErrorCode } from '@anvaya/shared'

/** What an app that was installed long ago does with an answer that knows more than it does. */

const BY_STATUS: Partial<Record<number, ErrorCode>> = {
  401: 'sign_in_required',
  403: 'wrong_origin',
  404: 'not_found',
  405: 'method_not_allowed',
  409: 'look_again',
  410: 'link_unusable',
  413: 'body_too_big',
  415: 'file_type_refused',
  429: 'too_many_tries',
}

/** The nearest refusal that it knows. */
export const codeFor = (status: number): ErrorCode =>
  BY_STATUS[status] ?? (status >= 500 ? 'internal' : 'invalid_request')

/** Leaves out whatever in a list is of a kind that it doesn't know, so that the rest can still be shown. */
export function withoutUnknownKinds(answer: unknown, issues: readonly { path: PropertyKey[] }[]): unknown {
  const kinds = issues.map(({ path }) => path).filter((path) => path.at(-1) === 'kind')
  const unknown = new Set(kinds.map((path) => path.slice(0, path.findLastIndex(Number.isInteger) + 1).join('/')))
  const known = (part: unknown, path: string): unknown => {
    const at = (key: number | string) => (path === '' ? String(key) : `${path}/${String(key)}`)
    if (Array.isArray(part)) return part.flatMap((one, i) => (unknown.has(at(i)) ? [] : [known(one, at(i))]))
    if (typeof part !== 'object' || part === null) return part
    return Object.fromEntries(Object.entries(part).map(([key, value]) => [key, known(value, at(key))]))
  }
  return known(answer, '')
}
