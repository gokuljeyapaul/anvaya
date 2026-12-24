import type { Case, Check, Job } from './check'
import { withServices } from './services'
import type { Provider } from './services'

const AT_ONCE = 4

export interface Asked {
  provider: Provider
  job: string
  one: Case
}

export interface Answered extends Asked {
  checks: Check[]
  /** Why there is nothing to score. */
  missing?: 'not recorded yet' | 'out of date'
  /** Something other than the answer went wrong. */
  problem?: string
}

export function casesOf(jobs: Job[], provider: Provider): Asked[] {
  return jobs.flatMap(({ id: job, cases }) => cases.map((one) => ({ provider, job, one })))
}

/** A few at a time, answered in the order they were listed, so the report never changes by chance. */
export async function ask(all: Asked[], live = { askProvider: false, askJudge: false }): Promise<Answered[]> {
  const answered: Answered[] = []
  const waiting = [...all.entries()]
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [i, asked] = next
      answered[i] = { ...asked, ...(await answerTo(asked, live)) }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
  return answered
}

async function answerTo(
  { provider, job, one }: Asked,
  live: { askProvider: boolean; askJudge: boolean },
): Promise<Omit<Answered, keyof Asked>> {
  try {
    const outcome = await withServices({ provider, job, id: one.id, ...live }, one.run)
    return 'result' in outcome ? { checks: outcome.result } : { checks: [], missing: outcome.missing }
  } catch (error) {
    return { checks: [], problem: `${job} ${one.id}: ${String(error).slice(0, 200)}` }
  }
}
