import { contract, ERROR_STATUS } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect, it } from 'vitest'

const ID = crypto.randomUUID()
const { input } = contract.setMyTag as Endpoint
const isTaken = (tag: object) => input.safeParse({ circleId: ID, tag }).success

it.each([
  ['words', { words: 'Chotu' }],
  ['40 characters', { words: 'அ'.repeat(40) }],
  ['whose and what', { of: { kind: 'child', id: ID }, what: 'dad' }],
  ['only what', { of: null, what: 'colleague' }],
])('a tag can be %s', (_, tag) => {
  expect(isTaken(tag)).toBe(true)
})

it.each([
  ['longer than 40 characters', { words: 'x'.repeat(41) }],
  ['a link', { words: 'www.example.com' }],
  ['more than one line', { words: 'Chotu\nand more' }],
  ['empty', { words: ' ' }],
  ['both at once', { words: 'Chotu', of: null, what: 'dad' }],
  ['a word that isn’t on the list', { of: null, what: 'boss' }],
  ['about somebody else', { words: 'Chotu', personId: ID }],
])('a tag can’t be %s', (_, tag) => {
  expect(isTaken(tag)).toBe(false)
})

it('a second parent has to say that they are one', () => {
  const { input: yes } = contract.becomeParent as Endpoint
  expect(yes.safeParse({ childId: ID, circleIds: [] }).success).toBe(false)
  expect(yes.safeParse({ childId: ID, circleIds: [], iAmTheirGuardian: false }).success).toBe(false)
  expect(yes.safeParse({ childId: ID, circleIds: [], iAmTheirGuardian: true }).success).toBe(true)
})

it('says why something is refused', () => {
  const codes = [
    'child_not_allowed_here',
    'circle_without_children',
    'parents_full',
    'not_only_parent',
    'last_parent',
  ] as const
  for (const code of codes) expect(ERROR_STATUS[code]).toBe(409)
})
