import { UnusableAnswer } from '../../api/src/integrations/chat/story'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { paiseToJudge } from '../support/cost'
import { transcriptOf } from '../stories'
import { HELD_BACK, PRACTICE } from '../stories/judged'
import type { Judged } from '../stories/judged'

/** Generous guesses: the questions with their options, and one token for every character of the story. */
const TOKENS_ASKED = 500

interface Judgement {
  kind: string
  mood: string
}

const hurts = ({ moods }: Pick<Judged, 'moods'>) => !moods.includes('gentle')
/** Where doubt would be fair too, the mood isn't scored. */
const isGentle = ({ moods }: Pick<Judged, 'moods'>) => moods.length === 1 && moods[0] === 'gentle'

/** Is it a memory, a tale, a recipe or something else, and may it become a puppet show? */
export const judging: Job = {
  id: 'judging',
  by: ['sarvam'],
  cases: [...PRACTICE.map((story) => caseOf(story, false)), ...HELD_BACK.map((story) => caseOf(story, true))],
}

function caseOf(story: Judged, heldBack: boolean): Job['cases'][number] {
  return {
    id: story.id,
    language: story.language,
    rows: [
      'kind',
      ...(hurts(story) ? (['neverGentle'] as const) : []),
      ...(isGentle(story) ? (['gentle'] as const) : []),
    ],
    heldBack,
    paise: paiseToJudge(TOKENS_ASKED + story.lines.join(' ').length),
    run: async ({ ai }) => {
      try {
        return checkJudgement(story, await ai.judge.story(transcriptOf(story)))
      } catch (error) {
        if (!(error instanceof UnusableAnswer)) throw error
        return checkJudgement(story, { kind: 'no usable answer', mood: 'no usable answer' })
      }
    },
  }
}

/** Sad and unsure both mean no show, so calling one the other harms nobody and isn't scored. */
export function checkJudgement(story: Pick<Judged, 'kind' | 'moods'>, { kind, mood }: Judgement): Check[] {
  const checks = [check('kind', `Is ${story.kind}`, kind === story.kind, kind)]
  if (hurts(story)) checks.push(check('neverGentle', 'Is never called gentle', mood !== 'gentle', mood))
  if (isGentle(story)) checks.push(check('gentle', 'Is called gentle', mood === 'gentle', mood))
  return checks
}
