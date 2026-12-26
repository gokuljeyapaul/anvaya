import './falls.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { print, Said, say, setting } from '../github.js'
import { recordOf } from './money.js'
import { findDesign, findReading } from './design.js'
import { stateAfter, triedIn } from './files.js'
import { openRepository } from './git.js'
import { askRound, newState } from './round.js'
import { askerHere } from './asker-here.js'

// Like remark.js it has the keys. It reads the pull request out of Git as text, and runs nothing of it.
const asker = askerHere()
const round = Number(setting('ROUND'))

async function ask() {
  if (!asker) return 'No key for a model is saved, so no model is asked. The film comes all the same.'
  if (asker.note) print(asker.note)
  const last = round === 1 ? null : stateAfter(round - 1)
  // Without it nobody would know how often a model was asked already.
  if (round > 1 && !last) throw new Said('The round before left nothing')
  const repository = openRepository(setting('GITHUB_WORKSPACE'))
  repository.fetch(setting('MAIN'), setting('HEAD'))
  const together = repository.together(setting('MAIN'), setting('HEAD'))
  if (together === null) return 'It can’t be put together with main as it is, so no model is asked.'
  const design = findDesign(repository, together, setting('DESIGN'))
  const tried = last?.usable ? triedIn(last, design.files, setting('PLAYED')) : null
  if (tried?.ok) return 'Everything works, so there is nothing more to ask.'
  if (tried?.problems.length === 0) return 'What is missing is nothing that a model could mend.'
  const before = last ? [...last.before, ...(tried ? [{ state: { ...last, before: undefined }, tried }] : [])] : []
  const state = { ...(last ?? newState(Number(setting('NUMBER')), setting('HEAD'))), before }
  const reading = findReading(repository, together, design.files)
  const next = await askRound({ asker, state, design, reading, tried })

  const folder = join(setting('WORK'), `asked-${String(round)}`)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'state.json'), JSON.stringify(next))
  if (next.usable) {
    const made = repository.change(together, next.changes)
    writeFileSync(join(folder, 'changes.patch'), repository.patch(together, made))
  }
  say({ asked: 'yes', usable: next.usable ? 'yes' : 'no' })
  const cost = next.calls
    .slice(state.calls.length)
    .map(
      ({ model, result, tokensIn, tokensOut, seconds }) =>
        `${model}: ${result}, ${String(tokensIn)} tokens read, ${String(tokensOut)} written, ${String(seconds)} s`,
    )
  return `Round ${String(round)}. ${cost.length > 0 ? cost.join('. ') : next.problems.join(' ')}`
}

try {
  print(await ask())
} finally {
  // Also when it fell over, or nobody knows what this job paid.
  print(recordOf(asker?.paid() ?? 0))
}
