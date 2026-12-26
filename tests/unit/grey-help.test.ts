import { expect, it } from 'vitest'
import { countryIn } from '../../web/src/flows/languages'
import { wordsFrom } from '../../web/src/flows/words'
import { en } from '../../web/src/copy/en'
import { en as grey } from '../../web-grey/src/copy/en'

it('says about help exactly what the owner decided', () => {
  const [ours, theirs] = [wordsFrom(grey.help, null).words, wordsFrom(en.help, null).words]
  const { notIn, ...words } = theirs
  expect(ours).toMatchObject(words)
  const india = { country: countryIn('IN') }
  expect([ours.notIn(india), notIn(india)]).toEqual(['Not in India?', 'Not in India?'])
})
