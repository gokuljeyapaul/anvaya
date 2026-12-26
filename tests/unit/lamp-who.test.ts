import { expect, it } from 'vitest'
import { figureOf } from '../../web-lamp/src/puppets/who'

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
