import { JOBS, oldMistakes } from './jobs'
import type { Row } from './marks'
import { MOST_IMPORTANT } from './most-important'
import { ask, casesOf } from './support/ask'
import type { Asked } from './support/ask'
import { spentPaise } from './support/cost'
import { chances } from './support/chances'
import { report } from './support/report'

/** Judging costs well under a paisa a story. */
const rupees = (paise: number) => `₹${(paise / 100).toFixed(paise < 100 ? 4 : 2)}`
const print = (text: string) => process.stdout.write(`${text}\n`)

const sarvam = casesOf(JOBS, 'sarvam')
const ollama = casesOf(
  JOBS.filter(({ by }) => by.includes('ollama')),
  'ollama',
)
/** Looked at while choosing thresholds, wording and settings, so only the promise that matters most counts here. */
const practice = sarvam.filter(({ one }) => one.heldBack === false)
const scored = sarvam.map((asked) =>
  practice.includes(asked) ? { ...asked, one: { ...asked.one, rows: asked.one.rows.filter(mustNeverFail) } } : asked,
)
// Asks no provider anything. Only the judge is needed.
const planted = casesOf([oldMistakes], 'ollama')

/** Returns the exit code. Names of jobs and stories narrow what is asked, never what is scored. */
export async function main(args: string[]): Promise<number> {
  const flags = new Set(args.filter((arg) => arg.startsWith('--')))
  const names = args.filter((arg) => !arg.startsWith('--'))
  const known = new Set([...sarvam, ...planted].flatMap(({ job, one }) => [job, one.id]))
  const unknown = names.filter((name) => !known.has(name))
  if (unknown.length > 0) {
    print(`There is no job or story called ${unknown.join(', ')}. Choose from: ${[...known].join(', ')}`)
    return 1
  }
  const named = ({ job, one }: Asked) => names.every((name) => name === job || name === one.id)

  if (flags.has('--ask-sarvam') && !(await askSarvam(named, names.length > 0, flags))) return 0
  if (flags.has('--ask-ollama')) await askOllama(named)

  if (flags.has('--chances')) {
    print(chances(practice.filter(({ job }) => job === 'judging').map(({ one }) => one.id)))
    return 0
  }
  const showAll = flags.has('--all')
  const reports = [
    report('SARVAM: what families get', await ask(scored), { gate: true, showAll }),
    report('PRACTICE: for choosing thresholds, wording and settings, so not a score', await ask(practice), {
      gate: false,
      showAll: true,
    }),
    report(
      'OLLAMA (gpt-oss:20b): not what families get. It shows that the scoring works, and never fails a build',
      await ask(ollama),
      { gate: false, showAll },
    ),
    report('THE EVALS THEMSELVES', await ask(planted), { gate: true, showAll }),
  ]
  for (const { text } of reports) print(text)
  if (!showAll) print('\nTo see everything that fell short: npm run evals -- --all')
  return reports.some(({ failed }) => failed) ? 1 : 0
}

/** Costs credits. Leaves out what is already recorded, unless it is asked for by name. False when nothing was spent. */
async function askSarvam(named: (one: Asked) => boolean, again: boolean, flags: Set<string>): Promise<boolean> {
  const wanted = sarvam
    .filter(named)
    .filter(({ job, one }) => !flags.has('--most-important') || MOST_IMPORTANT.has(`${job}/${one.id}`))
    .filter(({ one }) => one.heldBack === undefined || one.heldBack === flags.has('--held-back'))
  const now = await ask(wanted)
  // A held-back story is asked once. Asking again and keeping the better answer would make it practice.
  const chosen = now.filter(
    ({ missing, one }) => (again && !one.heldBack) || missing === 'not recorded yet' || missing === 'out of date',
  )
  for (const { id } of JOBS) {
    const cases = chosen.filter(({ job }) => job === id)
    if (cases.length > 0) print(`${id.padEnd(16)}${String(cases.length).padStart(3)} cases  about ${cost(cases)}`)
  }
  if (!flags.has('--held-back') && wanted.some(({ one }) => one.heldBack === false)) {
    print(
      'Where some cases are held back, only the practice ones are here. Add --held-back for the others, once everything is settled.',
    )
  }
  print(`${'Total'.padEnd(16)}${String(chosen.length).padStart(3)} cases  about ${cost(chosen)}`)
  if (!flags.has('--yes')) {
    print('Nothing was asked and nothing was spent. Add --yes to spend it.')
    return false
  }
  complain(await ask(chosen, { askProvider: true, askJudge: true }))
  print(`Spent about ${rupees(spentPaise())}.`)
  return true
}

const cost = (cases: Asked[]) => rupees(cases.reduce((sum, { one }) => sum + one.paise, 0))

/** Free. Asks Ollama's reader again, and the judge about every answer that is recorded. */
async function askOllama(named: (one: Asked) => boolean): Promise<void> {
  complain(await ask(ollama.filter(named), { askProvider: true, askJudge: true }))
  complain(await ask([...sarvam, ...planted].filter(named), { askProvider: false, askJudge: true }))
}

function complain(answered: { problem?: string }[]): void {
  for (const { problem } of answered) if (problem) print(`Could not ask ${problem}`)
}

function mustNeverFail(row: Row): boolean {
  return row === 'neverGentle'
}
