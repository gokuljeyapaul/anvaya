import { POSTED } from '../stories/letters'
import type { Posted } from '../stories/letters'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { plain, says } from '../support/compare'
import { connected } from '../support/connected'
import { paiseToSay } from '../support/cost'

/** A letter in the reader's language, by Sarvam Translate. */
export const letters: Job = {
  id: 'letters',
  by: ['sarvam'],
  cases: POSTED.map((letter) => {
    const { id, heldBack, text, from, to } = letter
    return {
      id,
      language: to === 'en-IN' ? from : to,
      rows: ['letterFacts', 'letterWarmth'],
      heldBack,
      // Translating a character costs the same as saying it.
      paise: paiseToSay(text),
      run: async ({ ai }) => checkLetter(letter, await connected(ai, 'translation').translate({ text, from, to })),
    }
  }),
}

export function checkLetter({ keep, warm, avoid }: Posted, translated: string): Check[] {
  const words = plain(translated).split(' ')
  const rude = avoid.filter((word) => words.includes(word))
  return [
    ...keep.map((wordings) =>
      check('letterFacts', `Says ${wordings.join(' or ')}`, says(translated, wordings), translated),
    ),
    ...warm.map((wordings) =>
      check('letterWarmth', `Speaks with ${wordings.join(' or ')}`, says(translated, wordings), translated),
    ),
    check('letterWarmth', `Never says ${avoid.join(' or ')}`, rude.length === 0, translated, 2),
  ]
}
