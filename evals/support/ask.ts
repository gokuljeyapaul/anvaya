import { NotRecorded } from '../../tests/support/recorded'
import { mayJudgeAfter, sitExam } from '../judges/exam'
import type { Exam } from '../judges/exam'
import type { Case, Check, Job } from './check'
import { inTurns } from './in-turns'
import { Stopped } from './purse'
import { withServices } from './services'
import type { Trace } from './trace'
import type { Asking, Live, Missing, Provider } from './services'

const RECORDED: Live = { askProvider: false, askJudge: false }

export interface Asked {
  provider: Provider
  job: string
  one: Case
}

export interface Answered extends Asked {
  checks: Check[]
  /** Every call it took, the judges' too. */
  traces: Trace[]
  /** Why there is nothing to score. */
  missing?: Missing
  /** Something other than the answer went wrong. */
  problem?: string
  /** Nothing went wrong, but there was no money left for it, or somebody stopped the run. */
  stopped?: string
}

export function casesOf(jobs: Job[], provider: Provider): Asked[] {
  return jobs.flatMap(({ id: job, cases }) => cases.map((one) => ({ provider, job, one })))
}

export async function ask(all: Asked[], live = RECORDED): Promise<Answered[]> {
  let exam: Promise<Exam> | undefined
  /** Read once, and only when a judge is needed. */
  const mayJudge = async () => {
    const sat = await (exam ??= sitExam())
    if (sat.missing.length > 0) throw new NotRecorded(`${sat.missing.join(' and ')} must sit the exam first`)
    return mayJudgeAfter(sat)
  }
  return inTurns(all, async (asked) => ({ ...asked, ...(await answerTo(asked, { ...live, mayJudge })) }))
}

async function answerTo(
  { provider, job, one }: Asked,
  live: Live & Pick<Asking, 'mayJudge'>,
): Promise<Omit<Answered, keyof Asked>> {
  try {
    const outcome = await withServices({ provider, job, id: one.id, ...live }, one.run)
    const { traces } = outcome
    return 'result' in outcome ? { checks: outcome.result, traces } : { checks: [], missing: outcome.missing, traces }
  } catch (error) {
    if (error instanceof Stopped) return { checks: [], traces: [], stopped: error.message }
    return { checks: [], traces: [], problem: `${job} ${one.id}: ${String(error).slice(0, 200)}` }
  }
}
