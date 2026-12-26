import { UnusableAnswer } from '../../api/src/integrations/chat/story'
import { linesOf } from '../../api/src/jobs/lines'
import { check, judged } from '../support/check'
import type { Check, Job } from '../support/check'
import { says } from '../support/compare'
import { paiseToThink } from '../support/cost'
import type { Judge } from '../judges/panel'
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
  const [added, changed] = await judge('captions', { meaning: expected.english, captions: said })
  return [
    ...plainChecks(expected, said),
    judged('captions', 'Adds nothing', { verdict: added, wanted: false }, everything, 2),
    judged('captions', 'Changes nothing', { verdict: changed, wanted: false }, everything, 2),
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
