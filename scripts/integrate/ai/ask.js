import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { print, say, setting } from '../github.js'
import { findDesign, findReading } from './design.js'
import { stateAfter, triedIn } from './files.js'
import { openRepository } from './git.js'
import { askRound, newState } from './round.js'

// The only program that has the key. It reads the pull request out of Git as text, and runs nothing of it.
const key = setting('OLLAMA_API_KEY').trim()
const [round, commit] = [Number(setting('ROUND')), setting('COMMIT')]

async function ask() {
  if (key === '') return 'No key for Ollama is saved, so no model is asked. The film comes all the same.'
  const last = round === 1 ? null : stateAfter(round - 1)
  // Without it nobody would know how often a model was asked already.
  if (round > 1 && !last) throw new Error('The round before left nothing')
  const tried = last?.usable ? triedIn(round - 1, setting('PLAYED')) : null
  if (tried?.ok) return 'Everything works, so there is nothing more to ask.'

  const repository = openRepository(setting('GITHUB_WORKSPACE'))
  repository.fetch(commit)
  const design = findDesign(repository, commit, setting('DESIGN'))
  const before = last ? [...last.before, ...(tried ? [{ state: { ...last, before: undefined }, tried }] : [])] : []
  const state = { ...(last ?? newState(Number(setting('NUMBER')), setting('HEAD'))), before }
  const reading = findReading(repository, commit, design.files)
  const next = await askRound({ key, send: fetch, state, design, reading, tried })

  const folder = join(setting('WORK'), `asked-${String(round)}`)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'state.json'), JSON.stringify(next))
  if (next.usable) {
    const made = repository.commit({ parent: commit, changes: next.changes, message: 'A round' })
    writeFileSync(join(folder, 'changes.patch'), repository.patch(commit, made))
  }
  say({ asked: 'yes', usable: next.usable ? 'yes' : 'no' })
  const calls = next.calls.filter((one) => one.round === round)
  const cost = calls.map(
    ({ model, result, tokensIn, tokensOut, seconds }) =>
      `${model}: ${result}, ${String(tokensIn)} tokens read, ${String(tokensOut)} written, ${String(seconds)} s`,
  )
  return `Round ${String(round)}. ${cost.join('. ')}`
}

print(await ask())
