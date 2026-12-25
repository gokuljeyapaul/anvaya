import type { Answered } from './ask'

/** What the judges don't agree about, for a person to decide. It counts neither for nor against anything. */
export function disputesIn(answered: Answered[]): string[] {
  return answered.flatMap(({ job, one, checks }) =>
    checks.flatMap(({ what, dispute }) =>
      dispute
        ? [
            `\n  ${job}, ${one.id}: ${what}\n    About: ${JSON.stringify(dispute.material)}`,
            ...dispute.opinions.map(({ judge, yes, why }) => `    ${judge}: ${yes ? 'yes' : 'no'}. ${why}`),
          ]
        : [],
    ),
  )
}

export function disputeReport(answered: Answered[], showAll: boolean): string {
  const count = answered.flatMap(({ checks }) => checks.filter(({ dispute }) => dispute)).length
  if (count === 0) return ''
  const title = `\nFOR PEOPLE TO DECIDE: ${String(count)} answers that the judges don't agree about, so they aren't counted`
  return [title, ...(showAll ? disputesIn(answered) : [])].join('\n')
}
