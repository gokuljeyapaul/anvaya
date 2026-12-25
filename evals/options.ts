import { GROUP_OF, GROUPS } from './groups'
import type { Group } from './groups'
import type { Asked } from './support/ask'
import { languageCalled } from './support/languages'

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
  /** Only one group or language. What is left of the cases, for asking and for the report. */
  isPart: boolean
  partOf: <T extends Asked>(all: T[]) => T[]
  /** A run kept earlier to compare with. Otherwise the last one here. */
  against: string | null
  /** Where to add a short table in Markdown. */
  summary: string | null
}

/** What was asked for, or what is wrong with it. A mistyped flag could cost money, so none is ignored. */
export function optionsFrom(args: string[], all: Asked[]): Options | string {
  const words = args.flatMap((arg) => (/^--\w+=/u.test(arg) ? arg.split(/=(.*)/su).slice(0, 2) : [arg]))
  const take = (flag: string): string | null => {
    const at = words.indexOf(flag)
    return at < 0 ? null : (words.splice(at, 2)[1] ?? '')
  }
  const limit = take('--most')
  if (limit !== null && !/^\d+(\.\d+)?$/u.test(limit)) return '--most needs an amount in rupees, such as --most 7'
  const part = partFrom(take('--group'), take('--language'))
  if (typeof part === 'string') return part

  const [against, summary] = [take('--against'), take('--summary')]
  if (against === '' || summary === '') return '--against and --summary need the name of a file'

  const flags = new Set(words.filter((word) => word.startsWith('--')))
  const wrong = [...flags].filter((flag) => !FLAGS.includes(flag))
  if (wrong.length > 0)
    return `There is no ${wrong.join(', ')}. Choose from: ${[...FLAGS, '--most', '--group', '--language', '--against', '--summary'].join(', ')}`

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
    ...part,
    ...{ against, summary },
    mostRupees: limit === null ? null : Number(limit),
    isNamed: (asked) => isAmong(asked.job, jobs) && isAmong(asked.one.id, stories) && part.partOf([asked]).length > 0,
  }
}

/** Only one group, one language, or both. Or what is wrong with that. */
function partFrom(group: string | null, said: string | null): Pick<Options, 'isPart' | 'partOf'> | string {
  if (group !== null && !isGroup(group)) return `--group needs one of: ${Object.keys(GROUPS).join(', ')}`
  const language = said === null ? null : languageCalled(said)
  if (language === undefined) return '--language needs one that Anvaya knows, such as tamil or ta-IN'
  const partOf = <T extends Asked>(all: T[]) =>
    all
      .filter(({ one }) => language === null || one.language === language)
      .map((asked) => (group === null ? asked : onlyRowsOf(group, asked)))
      .filter(({ one }) => one.rows.length > 0)
  return { isPart: group !== null || language !== null, partOf }
}

const isGroup = (word: string): word is Group => Object.hasOwn(GROUPS, word)

const onlyRowsOf = <T extends Asked>(group: Group, asked: T): T => ({
  ...asked,
  one: { ...asked.one, rows: asked.one.rows.filter((row) => GROUP_OF[row] === group) },
})
