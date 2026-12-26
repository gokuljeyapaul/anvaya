import { expect, it } from 'vitest'
import { arrived, happenedOn } from '../../web-grey/src/dates'

it.each([
  ['2026-12-26T08:00', 'Today'],
  ['2026-12-25T23:59', 'Yesterday'],
  ['2026-12-20T10:00', 'Sun'],
  ['2026-12-14T10:00', '14 Dec'],
  ['2025-06-02T10:00', 'Jun 2025'],
])('what arrived on %s says %s', (at, says) => {
  const words = { today: 'Today', yesterday: 'Yesterday' }
  expect(arrived(at, words, new Date('2026-12-26T09:00'))).toBe(says)
})

it('says no more about when something happened than anybody knows', () => {
  expect([{ year: 1974 }, { year: 1974, month: 6 }, { year: 1972, month: 2, day: 29 }].map(happenedOn)).toEqual([
    '1974',
    'June 1974',
    '29 February 1972',
  ])
})
