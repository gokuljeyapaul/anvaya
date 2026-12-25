import type { Row } from '../marks'
import type { Answered } from './ask'
import type { Dispute } from '../judges/panel'

interface Left {
  where: string
  dispute: Dispute
}

/** What the judges leave to people, for these rows. It counts neither for nor against anything. */
export const leftIn = (answered: Answered[], rows?: readonly Row[]): Left[] =>
  answered.flatMap(({ job, one, checks }) =>
    checks.flatMap(({ what, dispute, row }) =>
      dispute && one.rows.includes(row) && (rows?.includes(row) ?? true)
        ? [{ where: `${job}, ${one.id}: ${what}`, dispute }]
        : [],
    ),
  )

export function disputeReport(answered: Answered[], showAll: boolean): string {
  const left = leftIn(answered)
  if (left.length === 0) return ''
  const split = left.filter(({ dispute }) => dispute.opinions.length > 0)
  return [
    `\nFOR PEOPLE TO DECIDE: ${String(left.length)} checks, which aren't counted`,
    `  In ${String(split.length)} the judges don't agree. For ${String(left.length - split.length)} no judge has passed the exam.`,
    ...(showAll ? split.flatMap(asText) : []),
  ].join('\n')
}

const asText = ({ where, dispute }: Left) => [
  `\n  ${where}\n    About: ${JSON.stringify(dispute.material)}`,
  ...dispute.opinions.map(({ judge, yes, why }) => `    ${judge}: ${yes ? 'yes' : 'no'}. ${why}`),
]
