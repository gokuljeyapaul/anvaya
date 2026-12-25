import type { Asked } from './support/ask'

const FLAGS = [
  '--all',
  '--ask-lost',
  '--ask-ollama',
  '--ask-sarvam',
  '--chances',
  '--held-back',
  '--most-important',
  '--yes',
]

export interface Options {
  flags: ReadonlySet<string>
  /** Null when no limit was given. Then nothing is spent. */
  mostRupees: number | null
  /** Names of jobs and stories narrow what is asked, never what is scored. */
  isNamed: (one: Asked) => boolean
}

/** What was asked for, or what is wrong with it. A mistyped flag could cost money, so none is ignored. */
export function optionsFrom(args: string[], all: Asked[]): Options | string {
  const words = args.flatMap((arg) => (arg.startsWith('--most=') ? ['--most', arg.slice('--most='.length)] : [arg]))
  const at = words.indexOf('--most')
  const limit = at < 0 ? null : words.splice(at, 2)[1]
  if (limit !== null && !/^\d+(\.\d+)?$/u.test(limit ?? '')) return '--most needs an amount in rupees, such as --most 7'

  const flags = new Set(words.filter((word) => word.startsWith('--')))
  const wrong = [...flags].filter((flag) => !FLAGS.includes(flag))
  if (wrong.length > 0) return `There is no ${wrong.join(', ')}. Choose from: ${[...FLAGS, '--most'].join(', ')}`

  const names = words.filter((word) => !word.startsWith('--'))
  const jobs = new Set(all.map(({ job }) => job))
  const stories = new Set(all.map(({ one }) => one.id))
  const unknown = names.filter((name) => !jobs.has(name) && !stories.has(name))
  if (unknown.length > 0) {
    return `There is no job or story called ${unknown.join(', ')}. Choose from: ${[...jobs, ...stories].join(', ')}`
  }
  const isAmong = (name: string, known: ReadonlySet<string>) =>
    names.includes(name) || !names.some((one) => known.has(one))
  return {
    flags,
    mostRupees: limit === null ? null : Number(limit),
    isNamed: ({ job, one }) => isAmong(job, jobs) && isAmong(one.id, stories),
  }
}
