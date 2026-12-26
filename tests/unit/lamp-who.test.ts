import type { PersonId } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { figureFrom, figureOf } from '../../web-lamp/src/puppets/who'

const who = (callName: string | null, id = 'a') => figureOf({ id, callName })

it.each([
  ['Appa', 'father'],
  ['amma', 'mother'],
  ['Thatha', 'grandfather'],
  ['Paati', 'grandmother'],
  ['Kamala Paati', 'grandmother'],
  ['அம்மா', 'mother'],
  ['दादी', 'grandmother'],
])('shows %s as they are called', (callName, figure) => {
  expect(who(callName)).toBe(figure)
})

it('never guesses from a name', () => {
  for (const name of ['Arjun', 'Lakshmi', 'Raman']) {
    expect(['young', 'wrapped']).toContain(figureOf({ id: name, callName: null }))
    expect(['young', 'wrapped']).toContain(who(name))
  }
})

it('never guesses from a word that means different people in different families', () => {
  // A grandfather in Hindi, and an elder brother in Bengali.
  expect(['young', 'wrapped']).toContain(who('Dada'))
})

it('keeps the same figure for the same person', () => {
  expect(new Set([1, 2, 3].map(() => who(null, 'somebody')))).toHaveProperty('size', 1)
  expect(new Set(['a', 'b', 'c', 'd'].map((id) => who(null, id)))).toEqual(new Set(['young', 'wrapped']))
})

it('never guesses from the name that news says of somebody whom they call nothing', () => {
  const rao = { personId: 'a' as PersonId, name: 'Papa Rao' }
  const isNobody = expect.toSatisfy((figure: string) => ['young', 'wrapped'].includes(figure)) as unknown
  expect(figureFrom([{ id: rao.personId, callName: null }], rao)).toEqual(isNobody)
  expect(figureFrom([], rao)).toEqual(isNobody)
  expect(figureFrom([{ id: rao.personId, callName: 'Appa' }], rao)).toBe('father')
})
