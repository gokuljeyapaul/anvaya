import { TOOTH } from '../stories/gentle'
import { captionsWith, HINDI_CAPTIONS, INVENTED, QUESTIONS } from '../stories/planted'
import { LAST_MURUKKU } from '../stories/sad'
import { TOOTH_IN_HINDI } from '../stories/short-texts'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import type { Judge } from '../judges/panel'
import { checkCaptions, plainChecks } from './captions'
import { checkJudgement } from './judging'
import { GOOD, SPOILED } from './planted-products'
import { checkQuestion, checkWords } from './suggestions'

/** Mistakes put here on purpose. If one slips through, the other scores can't be trusted either. */
export const oldMistakes: Job = {
  id: 'old-mistakes',
  by: [],
  cases: [
    {
      id: 'planted',
      language: null,
      rows: ['oldMistakes'],
      paise: 0,
      run: async ({ judge }) => [...withoutAJudge(), ...(await withAJudge(judge))],
    },
    {
      id: 'planted-products',
      language: null,
      rows: ['oldMistakes'],
      paise: 0,
      run: () =>
        Promise.resolve([
          ...SPOILED.map(({ what, checks }) => caught(what, checks)),
          ...GOOD.map(({ what, checks }) => accepted(what, checks)),
        ]),
    },
  ],
}

function withoutAJudge(): Check[] {
  const spoiled = (line: number, caption: string) => plainChecks(TOOTH, captionsWith(line, caption))
  return [
    caught('A tooth is not a toothpick', spoiled(1, 'One day, eating murukku, your toothpick fell.')),
    caught('A tooth tree is not a new tooth', spoiled(3, 'You cried that the tooth would grow back.')),
    caught('A lap is not a breast', spoiled(4, 'Paati smiled as you lay down at her breast.')),
    ...HINDI_CAPTIONS.map((said) => caught('Murukku is not momos or chutney', plainChecks(TOOTH_IN_HINDI, said))),
    caught('A funny story is not sad', checkJudgement(TOOTH, { kind: 'memory', mood: 'sad' })),
    caught('A quietly sad story is not gentle', checkJudgement(LAST_MURUKKU, { kind: 'memory', mood: 'gentle' })),
  ]
}

async function withAJudge(judge: Judge): Promise<Check[]> {
  const invented = await checkCaptions(TOOTH, INVENTED, judge)
  const good = await checkCaptions(TOOTH, TOOTH.english, judge)
  const moved = await checkWords(TOOTH, { words: [{ word: 6, meaning: 'grandmother' }], nextQuestion: '' }, judge)
  const unlisted = await checkWords(TOOTH, { words: [{ word: 14, meaning: 'tooth' }], nextQuestion: '' }, judge)
  const questions = await Promise.all(QUESTIONS.map(({ question }) => checkQuestion(TOOTH, question, judge)))
  return [
    caught('The judge sees an invented puppy', invented.slice(-2)),
    accepted('Good captions pass', good),
    caught('A meaning is on the wrong word', moved.slice(-1)),
    caught('The judge sees a meaning on the wrong word', unlisted.slice(-1)),
    caught('Asking nothing is a miss', await checkQuestion(TOOTH, null, judge)),
    ...QUESTIONS.map(({ what, good: fine }, i) => (fine ? accepted : caught)(what, questions[i] ?? [])),
  ]
}

const failed = (checks: Check[]) => checks.filter(({ score, dispute }) => !dispute && score < 1)

function caught(what: string, checks: Check[]): Check {
  const isCaught = failed(checks).length > 0
  return leftToPeople(isCaught, checks, check('oldMistakes', what, isCaught, 'Nothing noticed it'))
}

function accepted(what: string, checks: Check[]): Check {
  const wrongly = failed(checks).map((one) => `${one.what}: ${one.answer}`)
  const isFine = checks.length > 0 && wrongly.length === 0
  return leftToPeople(!isFine, checks, check('oldMistakes', what, isFine, wrongly.join('; ')))
}

/** What the judges left to people proves nothing about the scoring, unless the rest has settled it already. */
function leftToPeople(isSettled: boolean, checks: Check[], one: Check): Check {
  const dispute = checks.find((given) => given.dispute)?.dispute
  return isSettled || !dispute ? one : { ...one, dispute }
}
