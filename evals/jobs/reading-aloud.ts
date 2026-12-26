import { textOf } from '../../api/src/jobs/lines'
import { check } from '../support/check'
import type { Job } from '../support/check'
import { likeness, plain } from '../support/compare'
import { paiseToHear, paiseToSay } from '../support/cost'
import { READ_ALOUD } from '../stories/short-texts'

/** Compared letter by letter, because a listener can't hear where a writer puts the spaces. */
const letters = (text: string) => Array.from(plain(text).replaceAll(' ', ''))
export const likenessBySound = (text: string, heard: string) => likeness(letters(text), letters(heard))

export const readingAloud: Job = {
  id: 'reading-aloud',
  by: ['sarvam'],
  cases: READ_ALOUD.map(({ id, language, text }) => ({
    id,
    language,
    rows: ['aloud'],
    paise: paiseToSay(text) + paiseToHear(text),
    run: async ({ ai, hear }) => {
      const { audio } = await ai.voice.readAloud({ text, language })
      const heard = textOf((await hear({ audio: new Uint8Array(audio), language })).words)
      return [check('aloud', `Says "${text}"`, likenessBySound(text, heard), heard)]
    },
  })),
}
