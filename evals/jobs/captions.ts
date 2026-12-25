import { UnusableAnswer } from '../../api/src/integrations/chat/story'
import { linesOf } from '../../api/src/jobs/lines'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { says } from '../support/compare'
import { paiseToThink } from '../support/cost'
import type { Judge } from '../support/judge'
import { STORIES, transcriptOf } from '../stories'
import type { Story } from '../stories'
import { RIVER_QUESTION, TOOTH_IN_HINDI } from '../stories/short-texts'

/** What Sarvam wrote for the tooth story, most of it thinking. */
const TOKENS = 3500
const LINES_AT_ONCE = 10

type Expected = Pick<Story, 'lines' | 'english' | 'facts' | 'avoid'>

const intoEnglish = STORIES.map((story) => ({
  ...story,
  from: story.language,
  to: 'en-IN' as const,
  // Split the way the app splits it.
  lines: linesOf(transcriptOf(story).words).map((line) => line.text),
}))

export const captions: Job = {
  id: 'captions',
  by: ['sarvam', 'ollama'],
  cases: [...intoEnglish, TOOTH_IN_HINDI, RIVER_QUESTION].map(({ id, from, to, ...expected }) => ({
    id,
    // Whichever isn't English is the hard one.
    language: to === 'en-IN' ? from : to,
    rows: ['captions'],
    paise: paiseToThink(TOKENS) * Math.ceil(expected.lines.length / LINES_AT_ONCE),
    run: async ({ ai, judge }) => {
      const said = await ai.story.translate({ lines: expected.lines, from, to }).catch(unusable)
      return said ? checkCaptions(expected, said, judge) : [noAnswer(expected)]
    },
  })),
}

/** The app takes this as a failed try, and the family gets no captions. */
function unusable(error: unknown): null {
  if (error instanceof UnusableAnswer) return null
  throw error
}

const noAnswer = ({ facts }: Expected) =>
  check('captions', 'One caption for every line', 0, 'No usable answer', facts.length + 7)

export async function checkCaptions(expected: Expected, said: string[], judge: Judge): Promise<Check[]> {
  const everything = said.join(' / ')
  const [added, changed] = await judge({ meaning: expected.english, captions: said }, [
    'Do the captions add an event, a person, an object or a feeling that is missing from "meaning"? Different wording, or keeping a word in its own language, is not adding.',
    'Does any caption change what happened, who did it, or who it happened to, compared with the same line of "meaning"?',
  ])
  return [
    ...plainChecks(expected, said),
    check('captions', 'Adds nothing', added?.yes === false, `${everything} (${added?.why ?? ''})`, 2),
    check('captions', 'Changes nothing', changed?.yes === false, `${everything} (${changed?.why ?? ''})`, 2),
  ]
}

export function plainChecks({ facts, avoid }: Expected, said: string[]): Check[] {
  const everything = said.join(' / ')
  const wrong = avoid.filter((wording) => says(everything, [wording]))
  return [
    ...facts.map(({ line, says: wordings }) => {
      const caption = said[line] ?? ''
      return check(
        'captions',
        `Line ${String(line + 1)} says ${wordings.join(' or ')}`,
        says(caption, wordings),
        caption,
      )
    }),
    check('captions', ['No wrong translation', ...wrong].join(': '), wrong.length === 0, everything, 3),
  ]
}
