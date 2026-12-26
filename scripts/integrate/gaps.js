import { createHash } from 'node:crypto'

/**
 * Something the backend can't do yet. `fails` and `unknown` are requests, and `marked` is something a designer drew.
 *
 * @typedef {{ flow: string, step: number }} Where
 * @typedef {Where & { kind: string, method?: string, route?: string, status?: number, words?: string }} Gap
 * @typedef {Where & { method: string, path: string, status: number }} Asked `status` is 0 when nobody answered
 */

/** An id, a number or a secret in an address: whatever has a digit and no ordinary word around it, or is very long. */
const OWN = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|(?=.*\d)[\w-]{16,}|[\w-]{40,})$/i

/** The address without whose it is. @param {string} path */
export const routeOf = (path) =>
  path
    .replace(/[?#].*$/, '')
    .split('/')
    .map((part) => (OWN.test(part) ? ':id' : part))
    .join('/')

/**
 * Only what is proven: a request that broke or that nobody knows, and what a designer marked. "Not found" for an address
 * we have may only mean "not yours", and any other refusal is the backend doing its work.
 *
 * @param {{ requests: Asked[], marks: (Where & { words: string })[], isKnown: (method: string, path: string) => boolean }} seen
 * @returns {Gap[]}
 */
export function gapsIn({ requests, marks, isKnown }) {
  /** @type {Gap[]} */
  const all = []
  for (const { method, path, status, flow, step } of requests) {
    const gap = { method, route: routeOf(path), status, flow, step }
    if (status >= 500) all.push({ kind: 'fails', ...gap })
    else if (status === 405 || (status === 404 && !isKnown(method, path))) all.push({ kind: 'unknown', ...gap })
  }
  for (const { words, flow, step } of marks) all.push({ kind: 'marked', words, flow, step })
  const once = new Map(all.toReversed().map((gap) => [fingerprint(gap), gap]))
  return all.filter((gap) => once.get(fingerprint(gap)) === gap)
}

/** The same for the same gap, wherever it is seen and however it fails. @param {Gap} gap */
export function fingerprint({ kind, method, route, words }) {
  const what = kind === 'marked' ? String(words).toLowerCase().trim().split(/\s+/).join(' ') : `${method} ${route}`
  return createHash('sha256').update(`${kind}\n${what}`).digest('hex').slice(0, 16)
}
