import { scoreOf } from '../support/score'
import type { CaseSeen, Run } from './run'

export interface Change {
  part: string
  job: string
  id: string
  /** From 0 to 1. Null when it couldn't be scored. */
  before: number | null
  after: number | null
  /** What went wrong, or came right. */
  what: string[]
}
export interface Changes {
  better: Change[]
  worse: Change[]
  /** Only in one of the two, so neither better nor worse. */
  added: string[]
  gone: string[]
}

const keyOf = ({ part, job, id }: CaseSeen) => `${part}: ${job}, ${id}`

/** Case by case, because two changes can hide each other in a score. */
export function compareRuns(before: Run, after: Run): Changes {
  const [old, now] = [byKey(before), byKey(after)]
  const both = [...now].flatMap(([key, one]) => {
    const was = old.get(key)
    return was ? [changeOf(was, one)] : []
  })
  const rise = ({ before: from, after: to }: Change) => (to ?? 0) - (from ?? 0)
  return {
    better: both.filter((one) => rise(one) > 0),
    worse: both.filter((one) => rise(one) < 0),
    added: [...now.keys()].filter((key) => !old.has(key)),
    gone: [...old.keys()].filter((key) => !now.has(key)),
  }
}

const byKey = ({ cases }: Run) => new Map(cases.map((one) => [keyOf(one), one]))
const settled = ({ checks }: CaseSeen) => checks.filter(({ dispute }) => !dispute)

function changeOf(was: CaseSeen, one: CaseSeen): Change {
  const { part, job, id } = one
  const [before, after] = [was, one].map((seen) => (settled(seen).length === 0 ? null : scoreOf(settled(seen))))
  const short = (seen: CaseSeen) =>
    settled(seen)
      .filter(({ score }) => score < 1)
      .map(({ what }) => what)
  const [wrongBefore, wrongNow] = [short(was), short(one)]
  const what = [
    ...wrongNow.filter((text) => !wrongBefore.includes(text)).map((text) => `falls short now: ${text}`),
    ...wrongBefore.filter((text) => !wrongNow.includes(text)).map((text) => `no longer falls short: ${text}`),
    ...(one.missing ? [one.missing] : []),
  ]
  return { part, job, id, before: before ?? null, after: after ?? null, what }
}
