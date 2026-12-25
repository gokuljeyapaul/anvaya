import { JOBS, oldMistakes } from './jobs'
import type { Row } from './marks'
import { askSarvam } from './live'
import { sitExam } from './judges/exam'
import { examReport } from './judges/exam-report'
import { optionsFrom } from './options'
import type { Options } from './options'
import { ask, casesOf } from './support/ask'
import type { Asked } from './support/ask'
import { chances } from './support/chances'
import { disputeReport } from './support/disputes'
import { groupReport } from './support/group-report'
import { report } from './support/report'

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

/** Returns the exit code. */
export async function main(args: string[]): Promise<number> {
  const options = optionsFrom(args, [...sarvam, ...planted])
  if (typeof options === 'string') {
    print(options)
    return 1
  }
  const { flags, isNamed } = options
  if (flags.has('--ask-sarvam') && !(await askSarvam(options))) return 0
  if (flags.has('--ask-ollama')) await askOllama(isNamed)

  if (flags.has('--chances')) {
    print(chances(practice.filter(({ job }) => job === 'judging').map(({ one }) => one.id)))
    return 0
  }
  return scoreAll(options)
}

async function scoreAll({ flags, isPart, partOf }: Options): Promise<number> {
  const showAll = flags.has('--all')
  // Marks and floors were set for all the cases together, so a part of them passes or fails nothing.
  const gate = !isPart
  const families = await ask(partOf(scored))
  const [practised, free, itself] = [await ask(partOf(practice)), await ask(partOf(ollama)), await ask(partOf(planted))]
  const reports = [
    report('SARVAM: what families get', families, { gate, showAll }),
    report('PRACTICE: for choosing thresholds, wording and settings, so not a score', practised, {
      gate: false,
      showAll: true,
    }),
    report(
      'OLLAMA (gpt-oss:20b): not what families get. It shows that the scoring works, and never fails a build',
      free,
      { gate: false, showAll },
    ),
    report('THE EVALS THEMSELVES', itself, { gate, showAll }),
  ]
  print(groupReport('WHAT A FAMILY WOULD FEEL, by Sarvam', families))
  if (isPart) print('  Only a part of the cases, so nothing passes or fails here.')
  for (const { text, isEmpty } of reports) if (!isEmpty) print(text)
  print(examReport(await sitExam(), showAll))
  print(disputeReport([...families, ...free, ...itself], showAll))
  if (!showAll) print('\nTo see everything that fell short: npm run evals -- --all')
  return reports.some(({ failed }) => failed) ? 1 : 0
}

/** Free. The judges sit their exam, then judge every answer that is recorded. Nothing is asked twice. */
async function askOllama(named: (one: Asked) => boolean): Promise<void> {
  await sitExam({ complain: (problem) => print(`Could not ask ${problem}`) })
  complain(await ask(ollama.filter(named), { askProvider: true, askJudge: true }))
  complain(await ask([...sarvam, ...planted].filter(named), { askProvider: false, askJudge: true }))
}

function complain(answered: { problem?: string }[]): void {
  for (const { problem } of answered) if (problem) print(`Could not ask ${problem}`)
}

function mustNeverFail(row: Row): boolean {
  return row === 'neverGentle'
}
