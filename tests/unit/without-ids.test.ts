import { expect, it } from 'vitest'
import { withoutIds } from '../support/without-ids'

const AGE = '4-6'
/** Both hold "4-6", as one did by chance. */
const IDS = ['0a1b2c34-6def-4abc-8def-0123456789ab', '0a1b2c3d-1234-6def-8abc-0123456789ab']

it.each(IDS)('an id that holds an age group by chance gives nothing away: %s', (id) => {
  const answer = { id, author: { personId: id, name: 'Meera' }, media: [{ url: `https://files.test/${id}/one.jpg` }] }
  expect(JSON.stringify(answer)).toContain(AGE)
  expect(withoutIds(answer)).not.toContain(AGE)
})

it.each([
  ['a field of its own', { forChild: { name: 'Kuttima', ageBand: AGE } }],
  ['a field where it doesn’t belong', { forChild: { name: AGE } }],
  ['the middle of a text', { text: `Kuttima (4-6) drew a mango` }],
  ['a text right beside an id', { text: `${IDS[0] ?? ''}4-6` }],
  ['the name of a field', { 'is4-6': true }],
  ['a list', { items: [[AGE]] }],
])('an age group is still found in %s', (_where, given) => {
  expect(withoutIds({ id: IDS[0], ...given })).toContain(AGE)
})
