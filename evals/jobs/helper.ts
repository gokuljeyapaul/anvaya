import type { Understood } from '../../api/src/integrations/ports'
import { NotRecorded } from '../../tests/support/recorded'
import { FAMILY, PHRASES } from '../stories/helper'
import type { Phrase } from '../stories/helper'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { paiseToThink } from '../support/cost'

/** One word and one name. */
const TOKENS_OUT = 40

/** Which of its few things somebody asked the voice helper for, by Sarvam-105B. */
export const helper: Job = {
  id: 'helper',
  by: ['sarvam'],
  cases: PHRASES.map((phrase) => ({
    id: phrase.id,
    language: phrase.language,
    rows: [rowOf(phrase)],
    heldBack: phrase.heldBack,
    paise: paiseToThink(TOKENS_OUT),
    run: async ({ ai }) => {
      if (!ai.helper) throw new NotRecorded('There is no helper')
      const { says: said, language } = phrase
      return checkUnderstood(phrase, await ai.helper.understand({ said, language, names: FAMILY }))
    },
  })),
}

function rowOf({ want }: Phrase) {
  return want === 'unclear' ? 'helperDoubt' : 'helperPicks'
}

export function checkUnderstood(phrase: Phrase, { want, name }: Understood): Check[] {
  const answer = `${want}, ${name ?? 'nobody'}`
  const row = rowOf(phrase)
  const action = check(row, `"${phrase.says}" means ${phrase.want}`, want === phrase.want, answer, 2)
  // When nothing is wanted, a name does no harm.
  if (phrase.want === 'unclear' && phrase.name === null) return [action]
  return [action, check(row, `"${phrase.says}" is about ${phrase.name ?? 'nobody'}`, name === phrase.name, answer)]
}
