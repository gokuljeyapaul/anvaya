import { contract, ERROR_STATUS } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect, it } from 'vitest'

const all = new Map(Object.entries<Endpoint>(contract))
const OURS = ['endHelper', 'seeHelper', 'startHelper', 'tellHelper']

it.each([
  ['seeHelper', 'GET', '/helper'],
  ['startHelper', 'POST', '/helper/conversations'],
  ['tellHelper', 'POST', '/helper/conversations/:conversationId/turns'],
  ['endHelper', 'DELETE', '/helper/conversations/:conversationId'],
])('offers %s at %s %s, only to someone signed in', (name, method, path) => {
  expect(all.get(name)).toMatchObject({ method, path, access: { who: 'signed_in' } })
})

it('has no other way to reach the helper', () => {
  const found = [...all].filter(([name, { path }]) => /helper/i.test(name + path)).map(([name]) => name)
  expect(found.toSorted()).toEqual(OURS)
})

it('says why there is no helper', () => {
  expect(ERROR_STATUS).toMatchObject({ ai_not_allowed: 403, helper_unavailable: 503 })
})

const ID = '5f0c1a52-3b1e-4c56-9a43-2d8f1c7b6e01'
it.each([
  ['a sound', { kind: 'said', audioId: ID, pendingId: null }, true],
  ['a recording', { kind: 'recording', audioId: ID }, true],
  ['a choice', { kind: 'choice', personId: ID }, true],
  ['a tap', { kind: 'tap', pendingId: ID, yes: true }, true],
  ['a tap that names no message', { kind: 'tap', yes: true }, false],
  ['words nobody heard', { kind: 'said', text: 'yes', pendingId: ID }, false],
  ['an action', { kind: 'action', want: 'delete' }, false],
])('takes %s: %o', (_what, turn, fine) => {
  const input = all.get('tellHelper')?.input
  expect(input, 'tellHelper').toBeDefined()
  expect(input?.safeParse({ conversationId: ID, turn }).success).toBe(fine)
})
