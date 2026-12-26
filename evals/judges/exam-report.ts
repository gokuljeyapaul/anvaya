import type { Language } from '@anvaya/shared'
import { nameOf } from '../support/languages'
import { percent } from '../support/score'
import { marksOf, mayJudgeAfter } from './exam'
import type { Exam, Graded } from './exam'
import { JUDGES } from './one-judge'
import { TOPICS } from './questions'
import type { Topic } from './questions'

const columns = (name: string, ...rest: string[]) => `  ${name.padEnd(22)}${rest.map((one) => one.padEnd(12)).join('')}`

/** How often each judge is right, and what it gets wrong. */
export function examReport(exam: Exam, showAll: boolean): string {
  const mayJudge = mayJudgeAfter(exam)
  const about = JUDGES.map((judge) => {
    const graded = exam.graded.filter((one) => one.judge === judge)
    if (exam.missing.includes(judge)) {
      return `\n${judge}: has not sat the whole exam, so it judges nothing. "npm run evals:free" asks it.`
    }
    const topics = Object.keys(TOPICS) as Topic[]
    const line = (name: string, some: Graded[], result = '') => {
      const { agrees, missed, blamed, of } = marksOf(some)
      return columns(name, String(of), percent(agrees), percent(missed), percent(blamed), result)
    }
    const languages = [...new Set(graded.map(({ one }) => one.language))] satisfies Language[]
    return [
      `\n${judge}`,
      columns('', 'answers', 'agrees', 'lets by', 'blames', ''),
      ...topics.map((topic) =>
        line(
          `About ${topic}`,
          graded.filter(({ one }) => one.topic === topic),
          mayJudge(judge, topic) ? 'passed' : 'FAILED, so not asked',
        ),
      ),
      line(
        'The hard ones',
        graded.filter(({ one }) => one.isHard),
      ),
      ...languages.map((language) =>
        line(
          nameOf(language),
          graded.filter(({ one }) => one.language === language),
        ),
      ),
      `  ${habits(exam, judge)}`,
      ...(showAll ? graded.filter(isWrong).map(mistake) : []),
    ].join('\n')
  })
  return ['', 'THE JUDGES: their exam, on made-up answers of which half are wrong', ...about].join('\n')
}

const isWrong = ({ one, accepted }: Graded) => accepted !== (one.wrong === null)
const mistake = ({ one, accepted, why }: Graded) =>
  `    ${accepted ? 'Let by' : 'Blamed'}: ${nameOf(one.language)}, ${one.id}${one.wrong ? ` (${one.wrong})` : ''}\n      ${why}`

/** Whether it likes what is longer, or what comes first. */
function habits({ compared }: Exam, judge: string): string {
  const own = compared.filter((one) => one.judge === judge)
  const longWrong = own.filter(({ pair }) => pair.wrong.length > pair.right.length)
  const count = (some: number, of: number) => `${String(some)} of ${String(of)}`
  const fooled = longWrong.filter(({ chose }) => chose.includes('wrong')).length
  const turned = own.filter(({ chose: [first, second] }) => first !== second).length
  const wrong = own.filter(({ chose }) => chose.every((one) => one === 'wrong')).length
  return `Comparing two: chose a longer, wrong one in ${count(fooled, longWrong.length)}, changed its mind with the order in ${count(turned, own.length)}, wrong both ways in ${count(wrong, own.length)}`
}
