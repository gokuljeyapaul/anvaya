import { SPOKEN } from '../stories/letters'
import type { Spoken } from '../stories/letters'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { likeness, plain, says } from '../support/compare'
import { connected } from '../support/connected'
import { paiseToDictate, paiseToSay } from '../support/cost'
import { onAPhone, START_OF_WEBM } from '../support/phone'
import { untilDone } from '../support/until-done'

/** Two ways to spell one word are this alike, letter for letter. */
const SAME_WORD = 0.6

/** A made voice says a letter with every "um", a pretend phone records it, and Dictate writes it neatly. */
export const dictation: Job = {
  id: 'dictation',
  by: ['sarvam'],
  cases: SPOKEN.map((letter) => {
    const { id, language, heldBack, says: text } = letter
    return {
      id,
      language,
      rows: ['dictatedKept', 'dictatedTidy', 'dictatedAdded'],
      heldBack,
      paise: paiseToSay(text) + paiseToDictate(text),
      // Once the answer is saved, forget.ts has Dictate forget it.
      run: async ({ ai, recording }) => {
        const port = connected(ai, 'dictation')
        const sound = recording ? onAPhone((await ai.voice.readAloud({ text, language })).audio) : START_OF_WEBM
        const file = new Blob([sound])
        const { jobId } = await port.startTidying({ audio: file.stream(), bytes: file.size, language })
        const written = await untilDone(recording, () => port.fetchLetter(jobId))
        return checkDictated(letter, written.text)
      },
    }
  }),
}

export function checkDictated({ says: said, keep, drop, alsoFine = [] }: Omit<Spoken, 'id'>, written: string): Check[] {
  const words = plain(written).split(' ')
  const added = words.filter((word) => !comesFrom(word, plain([said, ...alsoFine].join(' ')).split(' ')))
  return [
    ...keep.map((wordings) =>
      check('dictatedKept', `Keeps ${wordings.join(' or ')}`, says(written, wordings), written),
    ),
    ...drop.map((word) => check('dictatedTidy', `Leaves out "${word}"`, !words.includes(plain(word)), written)),
    // One odd word is a mishearing. Two are something nobody said.
    check('dictatedAdded', 'Adds nothing', added.length < 2, `${written} (added: ${added.join(' ')})`),
  ]
}

/** Spaces fall in different places, so two words together count as one too. */
function comesFrom(word: string, said: string[]): boolean {
  const pairs = said.map((one, i) => one + (said[i + 1] ?? ''))
  return [...said, ...pairs].some((one) => likeness(Array.from(one), Array.from(word)) >= SAME_WORD)
}
