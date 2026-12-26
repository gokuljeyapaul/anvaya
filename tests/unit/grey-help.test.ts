import { expect, it } from 'vitest'
import { countryIn } from '../../web/src/flows/languages'
import { wordsFrom } from '../../web/src/flows/words'
import { en } from '../../web/src/copy/en'
import { help } from '../../web-grey/src/copy/help'

it('says about help exactly what the owner decided', () => {
  const [ours, theirs] = [wordsFrom(help, null).words, wordsFrom(en.help, null).words]
  const { notIn, ...words } = theirs
  expect(ours).toMatchObject(words)
  const india = { country: countryIn('IN') }
  expect([ours.notIn(india), notIn(india)]).toEqual(['Not in India?', 'Not in India?'])
})
