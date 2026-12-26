import { GROUPS } from '../groups'
import { likely, noteOn } from '../support/group-report'
import { nameOf } from '../support/languages'
import { percent } from '../support/score'
import { compareRuns } from './compare'
import type { Change } from './compare'
import type { Run } from './run'

const MOST_LISTED = 20
/** Names and texts of ours can hold a sign that Markdown would take for a table's edge, or a page for a tag. */
const plain = (text: string) => text.replaceAll('|', '/').replaceAll('<', '&lt;').replaceAll(/\s+/gu, ' ')
const row = (cells: string[]) => `| ${cells.map(plain).join(' | ')} |`

/** For the summary of a pull request, in Markdown. */
export function summaryOf(run: Run, main: Run | null): string {
  const lines = run.groups.map(({ group, of, scored }) => {
    const before = main?.groups.find((one) => one.group === group)?.scored?.score
    if (!scored)
      return row([GROUPS[group], '-', '-', before === undefined ? '-' : percent(before), `0 of ${String(of)}`, '-', ''])
    const { score, cases, range, weakest } = scored
    const language = weakest ? `${nameOf(weakest.language)}, ${percent(weakest.score)}` : '-'
    const count = `${String(cases)} of ${String(of)}`
    return row([
      GROUPS[group],
      percent(score),
      likely(range),
      main ? changed(before, score) : '-',
      count,
      language,
      noteOn(scored),
    ])
  })
  return [
    '### What a family would feel',
    '',
    row(['', 'Score', 'Likely', 'Against main', 'Cases', 'Weakest language', '']),
    row(Array<string>(7).fill('---')),
    ...lines,
    '',
    ...(main ? changesSince(main, run) : ['Main could not be compared: it has no run of its own to look at.']),
    '',
  ].join('\n')
}

export function changed(before: number | undefined, now: number): string {
  if (before === undefined) return 'new'
  const points = (now - before) * 100
  return Math.abs(points) < 0.05 ? 'the same' : `${points > 0 ? '+' : ''}${points.toFixed(1)}`
}

function changesSince(main: Run, run: Run): string[] {
  const { better, worse, added, gone } = compareRuns(main, run)
  if ([better, worse, added, gone].every((some) => some.length === 0)) return ['No case changed against main.']
  return [
    ...listed('Worse than on main', worse.map(asLine)),
    ...listed('Better than on main', better.map(asLine)),
    ...listed('New', added),
    ...listed('Gone', gone),
  ]
}

const share = (score: number | null) => (score === null ? 'nothing' : percent(score))
const asLine = ({ part, job, id, before, after, what }: Change) =>
  `${part}: ${job}, ${id}, from ${share(before)} to ${share(after)}. ${what.join('; ')}`

function listed(title: string, lines: string[]): string[] {
  if (lines.length === 0) return []
  const more = lines.length > MOST_LISTED ? [`- and ${String(lines.length - MOST_LISTED)} more`] : []
  return [
    `**${title}: ${String(lines.length)}**`,
    '',
    ...lines.slice(0, MOST_LISTED).map((one) => `- ${plain(one)}`),
    ...more,
    '',
  ]
}
