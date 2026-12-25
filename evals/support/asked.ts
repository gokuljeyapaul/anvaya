import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { harmlessAnswer } from '../../tests/support/harmless'
import { kept } from './folders'
import { PRODUCTS } from './steps'
import type { Step } from './steps'

/**
 * `sent` and never answered may have been paid for, and what it bought is lost.
 * `refused` and `failed` were free, so they may be asked again.
 */
type State = 'sent' | 'answered' | 'refused' | 'failed'

/** One thing Sarvam was asked. Never holds a header or a signed link. */
export interface Asked {
  step: Step
  /** Which question, as a fingerprint. */
  key: string
  state: State
  paise: number
  status: number | null
  answer: unknown
  /** For a dictation: its result is saved, or it failed. So Dictate can forget it. */
  isOver?: boolean
  isForgotten?: boolean
}
/** Of a dictation. */
export const jobIdOf = ({ answer }: Asked) => (answer as { job_id?: string } | null)?.job_id

export interface AskedFile {
  file: URL
  asked: Asked
}

export const fingerprint = (...parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)

/** A file for each question of a case, so nothing that was paid for is ever only in memory. */
export function notebook(job: string, id: string) {
  const folder = new URL(`${job}/${id}/`, kept('.asked'))
  const attempts = (step: Step, key: string) =>
    filesIn(folder).filter(({ asked }) => asked.step === step && asked.key === key)

  return {
    all: (step: Step) => filesIn(folder).filter(({ asked }) => asked.step === step),
    latest: (step: Step, key: string): AskedFile | null => attempts(step, key).at(-1) ?? null,

    /** Fails if somebody else is asking the same at this very moment. */
    begin(step: Step, key: string, paise: number): AskedFile {
      mkdirSync(folder, { recursive: true })
      const attempt = String(attempts(step, key).length + 1).padStart(2, '0')
      const file = new URL(`${step}-${key}-${attempt}.saved`, folder)
      const asked: Asked = { step, key, state: 'sent', paise, status: null, answer: null }
      writeFileSync(file, JSON.stringify(asked), { flag: 'wx' })
      return { file, asked }
    },
  }
}

/** Written beside it and then swapped, so a stop halfway never leaves half an answer. */
export function keep(one: AskedFile, changes: Partial<Asked>): void {
  Object.assign(one.asked, changes)
  one.asked.answer = harmlessAnswer(one.asked.answer)
  const draft = new URL(`${one.file.href}.new`)
  writeFileSync(draft, JSON.stringify(one.asked))
  renameSync(draft, one.file)
}

/** Everything ever asked, for every case. */
export function everythingAsked(): AskedFile[] {
  return foldersIn(kept('.asked')).flatMap(foldersIn).flatMap(filesIn)
}

/** What was spent so far, in this run and all before it, for each product. */
export function spentByProduct(): Map<string, number> {
  const spent = new Map<string, number>()
  for (const { asked } of everythingAsked()) {
    const product = PRODUCTS[asked.step]
    if (product) spent.set(product, (spent.get(product) ?? 0) + asked.paise)
  }
  return spent
}
export const spentPaise = () => [...spentByProduct().values()].reduce((sum, paise) => sum + paise, 0)

function foldersIn(folder: URL): URL[] {
  if (!existsSync(folder)) return []
  const found = readdirSync(folder, { withFileTypes: true }).filter((one) => one.isDirectory())
  return found.map(({ name }) => new URL(`${name}/`, folder))
}

function filesIn(folder: URL): AskedFile[] {
  if (!existsSync(folder)) return []
  const names = readdirSync(folder).filter((name) => name.endsWith('.saved'))
  return names.toSorted().map((name) => {
    const file = new URL(name, folder)
    return { file, asked: JSON.parse(readFileSync(file, 'utf8')) as Asked }
  })
}
