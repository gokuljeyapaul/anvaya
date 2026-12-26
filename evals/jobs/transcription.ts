import { textOf } from '../../api/src/jobs/lines'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { likeness, plain, says } from '../support/compare'
import { paiseToHear, paiseToSay } from '../support/cost'
import { onAPhone, START_OF_WEBM } from '../support/phone'
import { STORIES } from '../stories'
import type { Story } from '../stories'

/** A made voice tells the story, a pretend phone records it, and Saaras writes it down. */
export const transcription: Job = {
  id: 'transcription',
  by: ['sarvam'],
  cases: STORIES.filter((story) => story.listenFor).map((story) => {
    const { id, language } = story
    const text = story.lines.join(' ')
    return {
      id,
      language,
      rows: ['heard', 'keyWords'],
      paise: paiseToSay(text) + paiseToHear(text),
      run: async ({ ai, hear, recording }) => {
        const audio = recording ? onAPhone((await ai.voice.readAloud({ text, language })).audio) : START_OF_WEBM
        return checkHeard(story, textOf((await hear({ audio, language })).words))
      },
    }
  }),
}

export function checkHeard({ lines, listenFor = [], sameAs = {} }: Story, heard: string): Check[] {
  const wordsOf = (text: string) =>
    plain(text)
      .split(' ')
      .map((word) => sameAs[word] ?? word)
  return [
    check('heard', 'The words are right', likeness(wordsOf(lines.join(' ')), wordsOf(heard)), heard),
    ...listenFor.map((wordings) => check('keyWords', `Hears ${wordings.join(' or ')}`, says(heard, wordings), heard)),
  ]
}
