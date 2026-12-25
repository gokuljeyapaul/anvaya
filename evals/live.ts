import { JOBS } from './jobs'
import { MOST_IMPORTANT } from './most-important'
import type { Options } from './options'
import { ask, casesOf } from './support/ask'
import type { Answered, Asked } from './support/ask'
import { spentByProduct, spentPaise } from './support/asked'
import { rupees } from './support/cost'
import { forgetLetters } from './support/forget'
import { createPurse } from './support/purse'
import type { Purse } from './support/purse'

const PAISE_IN_A_RUPEE = 100
const print = (text: string) => process.stdout.write(`${text}\n`)
const cost = (cases: Asked[]) => rupees(cases.reduce((sum, { one }) => sum + one.paise, 0))

/** Costs credits. Leaves out whatever is recorded already. False when nothing was asked. */
export async function askSarvam(options: Options): Promise<boolean> {
  const { flags, mostRupees, isNamed } = options
  const wanted = casesOf(JOBS, 'sarvam')
    .filter(isNamed)
    .filter(({ job, one }) => !flags.has('--most-important') || MOST_IMPORTANT.has(`${job}/${one.id}`))
    .filter(({ one }) => one.heldBack === undefined || one.heldBack === flags.has('--held-back'))
  // Asking again and keeping the better answer would be cheating, and costs twice.
  const chosen = (await ask(wanted)).filter(
    ({ missing }) => missing === 'not recorded yet' || missing === 'out of date',
  )
  preview(chosen, wanted, flags)
  if (!flags.has('--yes') || mostRupees === null) {
    print('Nothing was asked and nothing was spent. Add --yes and a limit in rupees, such as --most 7, to spend it.')
    return false
  }
  const purse = createPurse(mostRupees * PAISE_IN_A_RUPEE)
  const answered = await untilStopped(purse, () => askOneByOne(chosen, purse, flags.has('--ask-lost'), mostRupees))
  await tidyUp()
  sayWhatIsLeft(answered)
  return true
}

function preview(chosen: Asked[], wanted: Asked[], flags: ReadonlySet<string>): void {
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
  if (spentPaise() > 0) print(`Spent so far, in earlier runs: ${rupees(spentPaise())}`)
}

/** One at a time, so there is never more than one paid question in the air. */
async function askOneByOne(chosen: Asked[], purse: Purse, askLost: boolean, most: number): Promise<Answered[]> {
  const all: Answered[] = []
  for (const one of chosen) {
    const [answered] = await ask([one], { askProvider: true, askJudge: true, purse, askLost })
    if (!answered) continue
    all.push(answered)
    const { problem, stopped } = answered
    print(`\n${one.job} ${one.one.id}: ${problem || stopped ? `not finished. ${problem ?? stopped ?? ''}` : 'done'}`)
    print(`  ${runningCost(most)}`)
  }
  return all
}

function runningCost(most: number): string {
  const each = [...spentByProduct()].map(([product, paise]) => `${product} ${rupees(paise)}`)
  return [...each, `in all ${rupees(spentPaise())} of ₹${String(most)}`].join(', ')
}

/** The first Ctrl+C waits for the answer that is on its way. A second one doesn't. */
async function untilStopped<T>(purse: Purse, work: () => Promise<T>): Promise<T> {
  const stop = () => {
    print('\nStopping. Whatever is paid for already is still fetched. Press Ctrl+C again to leave at once.')
    purse.close('You asked to stop.')
  }
  const signals = ['SIGINT', 'SIGTERM'] as const
  for (const signal of signals) process.once(signal, stop)
  try {
    return await work()
  } finally {
    for (const signal of signals) process.off(signal, stop)
  }
}

async function tidyUp(): Promise<void> {
  const left = await forgetLetters()
  if (left.length === 0) return
  print('\nStill at Dictate, which deletes them itself after a week. Running this again deletes them sooner:')
  for (const { jobId, isOver } of left) print(`  ${jobId}${isOver ? '' : ' (its answer is still to come)'}`)
}

function sayWhatIsLeft(answered: Answered[]): void {
  print(`\nSpent ${rupees(spentPaise())} in all, this run and earlier ones together.`)
  const left = answered.filter(({ problem, stopped }) => problem ?? stopped)
  if (left.length === 0) return
  print(`Not finished: ${left.map(({ job, one }) => `${job} ${one.id}`).join(', ')}.`)
  print('Run the same command again to go on. What was paid for is saved, and is not asked again.')
  if (left.some(({ problem }) => /Lost|in time/u.test(problem ?? ''))) {
    print('If an answer was lost on its way, or never comes, --ask-lost asks for it again, and may pay for it again.')
  }
}
