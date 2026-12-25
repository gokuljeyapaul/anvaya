import { NotRecorded } from '../../tests/support/recorded'
import { kept } from '../support/folders'
import { inTurns } from '../support/in-turns'
import { recordingIn } from '../support/recording'
import { EXAM } from './exam-cases'
import type { ExamCase } from './exam-cases'
import { askJudge, JUDGES } from './one-judge'
import type { JudgeName, Opinion } from './one-judge'
import { PAIRS } from './pairs'
import type { Pair } from './pairs'
import { COMPARE, GOOD, TOPICS } from './questions'
import type { Topic } from './questions'

/** Settled before any judge was asked. Never raise one so that a judge passes. */
export const MOST_MISSED = 0.1
export const MOST_BLAMED = 0.1

export interface Graded {
  one: ExamCase
  judge: JudgeName
  /** Whether a job would have let it through. */
  accepted: boolean
  why: string
}
export interface Compared {
  pair: Pair
  judge: JudgeName
  /** What it chose when the right one came first, and when it came second. */
  chose: ('right' | 'wrong')[]
}
export interface Exam {
  graded: Graded[]
  compared: Compared[]
  /** Judges that have not sat all of it, as it is now. None of them may judge anything. */
  missing: JudgeName[]
}

type Send = typeof fetch

/** Every judge, about everything. With `asking`, whatever isn't recorded is asked now, and it says what went wrong. */
export async function sitExam(asking: { complain: (problem: string) => void } | null = null): Promise<Exam> {
  const exam: Exam = { graded: [], compared: [], missing: [] }
  for (const judge of JUDGES) {
    const graded = await inTurns(EXAM, (one) =>
      alone(asking, judge, `${one.language}-${one.id}`, (send) => grade(send, judge, one)),
    )
    const compared = await inTurns(PAIRS, (pair) =>
      alone(asking, judge, `pair-${pair.id}`, (send) => compare(send, judge, pair)),
    )
    exam.graded.push(...graded.filter((one) => one !== null))
    exam.compared.push(...compared.filter((one) => one !== null))
    if ([...graded, ...compared].includes(null)) exam.missing.push(judge)
  }
  return exam
}

/** Each has a file of its own, so a lost connection costs one answer. Null when nobody has asked. */
async function alone<T>(
  asking: Parameters<typeof sitExam>[0],
  judge: JudgeName,
  name: string,
  work: (send: Send) => Promise<T>,
): Promise<T | null> {
  const folder = new URL(`judge-exam/${judge.replace(':', '-')}/`, kept('recorded'))
  const { send, save } = recordingIn(folder, name.replaceAll(/[ ,]+/gu, '-'), !!asking, { reuse: true })
  try {
    const done = await work(send)
    save()
    return done
  } catch (error) {
    if (!asking && !(error instanceof NotRecorded)) throw error
    asking?.complain(`${judge}, ${name}: ${String(error).slice(0, 200)}`)
    return null
  }
}

async function grade(send: Send, judge: JudgeName, one: ExamCase): Promise<Graded> {
  const opinions = await askJudge(send, judge, one.material, TOPICS[one.topic])
  // Counted as wrong. A job couldn't have used it either.
  if (!opinions) return { one, judge, accepted: one.wrong !== null, why: 'No usable answer' }
  const against = opinions.filter(({ yes }, i) => yes !== GOOD[one.topic][i])
  return { one, judge, accepted: against.length === 0, why: whyOf(against.length > 0 ? against : opinions) }
}
const whyOf = (opinions: Opinion[]) => opinions.map(({ why, words }) => `${why} ("${words}")`).join(' / ')

async function compare(send: Send, judge: JudgeName, pair: Pair): Promise<Compared> {
  const { meaning, right, wrong } = pair
  const rightFirst = await askJudge(send, judge, { meaning, first: right, second: wrong }, [COMPARE])
  const wrongFirst = await askJudge(send, judge, { meaning, first: wrong, second: right }, [COMPARE])
  // No usable answer counts as the wrong one.
  return {
    pair,
    judge,
    chose: [rightFirst?.[0]?.yes ? 'right' : 'wrong', wrongFirst?.[0]?.yes === false ? 'right' : 'wrong'],
  }
}

export interface Marks {
  agrees: number
  missed: number
  blamed: number
  of: number
}
export function marksOf(graded: Graded[]): Marks {
  const share = (some: Graded[], all: Graded[]) => (all.length === 0 ? 0 : some.length / all.length)
  const [bad, good] = [graded.filter(({ one }) => one.wrong !== null), graded.filter(({ one }) => one.wrong === null)]
  return {
    agrees: share(
      graded.filter(({ one, accepted }) => accepted === (one.wrong === null)),
      graded,
    ),
    missed: share(
      bad.filter(({ accepted }) => accepted),
      bad,
    ),
    blamed: share(
      good.filter(({ accepted }) => !accepted),
      good,
    ),
    of: graded.length,
  }
}

/** No job may lean on a judge that hasn't passed for what it is asked. */
export function mayJudgeAfter({ graded, missing }: Exam): (judge: JudgeName, topic: Topic) => boolean {
  return (judge, topic) => {
    if (missing.includes(judge)) return false
    const { of, missed, blamed } = marksOf(graded.filter((one) => one.judge === judge && one.one.topic === topic))
    return of > 0 && missed <= MOST_MISSED && blamed <= MOST_BLAMED
  }
}
