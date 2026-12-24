import { check } from '../support/check'
import type { Job } from '../support/check'
import { changes, plain } from '../support/compare'
import { paiseToSay } from '../support/cost'
import { SPELLED } from '../stories/short-texts'

export const spelling: Job = {
  id: 'spelling',
  by: ['sarvam'],
  cases: SPELLED.map(({ word, from, as }) => ({
    id: as[0],
    rows: ['spelling'],
    paise: paiseToSay(word),
    run: async ({ ai }) => {
      const spelled = await ai.spelling.transliterate({ text: word, from, to: 'en-IN' })
      return [check('spelling', `${word} looks like ${as.join(' or ')}`, looksLike(spelled, as), spelled)]
    },
  })),
}

/** One sound in five may differ, after the choices every family makes its own way. */
export function looksLike(spelled: string, accepted: string[]): boolean {
  const heard = Array.from(sound(spelled))
  return accepted.some((one) => changes(Array.from(sound(one)), heard) <= Math.floor(sound(one).length / 5))
}

/** "thaathaa", "thatha" and "tata" are the same word to someone who knows it. */
function sound(word: string): string {
  return plain(word.normalize('NFD').replaceAll(/\p{M}/gu, ''))
    .replaceAll('ee', 'i')
    .replaceAll('oo', 'u')
    .replaceAll(/([tdzkgbp])h/gu, '$1')
    .replaceAll('w', 'v')
    .replaceAll(/(.)\1+/gu, '$1')
}
