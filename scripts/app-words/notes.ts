import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Doubt } from '../../api/src/integrations/app-words-port'
import type { Forms } from '../../web/src/flows/say'
import { isSame } from '../../web/src/flows/words'
import type { LanguageFile, Translated } from '../../web/src/flows/words'

export interface Doubted {
  /** What is doubted. Once somebody changes the translation, the doubt is gone. */
  to: string | Forms
  by: string
  doubts: Doubt[]
}
/** What AI readers said about a language, in `src/copy/reading/`. Only for a person who reads it. No screen has it. */
export interface Notes {
  /** By their place in the copy. A person should read these first. */
  doubts: Record<string, Doubted>
  /** What one AI changed because another one doubted it. It says yes easily, so these come next. */
  changed: Record<string, { to: string | Forms; was: string | Forms | null; why: string[] }>
  /** What Sarvam has read as it is now, so that it isn't paid for again. */
  vetted: Record<string, Pick<Translated, 'en' | 'to'>>
}

const pathOf = (folder: string, language: string) => join(folder, 'reading', `${language}.json`)

export function readNotes(folder: string, language: string): Notes {
  const path = pathOf(folder, language)
  if (!existsSync(path)) return { doubts: {}, changed: {}, vetted: {} }
  return JSON.parse(readFileSync(path, 'utf8')) as Notes
}

/** Only what is still about a sentence as it is. */
export function saveNotes(folder: string, { language, byAi }: LanguageFile, { doubts, changed, vetted }: Notes): void {
  const isStill = (path: string, to: Translated['to']) => {
    const now = byAi.sentences[path]?.to
    return now !== undefined && now !== null && to !== null && isSame(now, to)
  }
  const still = {
    doubts: Object.fromEntries(Object.entries(doubts).filter(([path, { to }]) => isStill(path, to))),
    changed: Object.fromEntries(Object.entries(changed).filter(([path, { to }]) => isStill(path, to))),
    vetted: Object.fromEntries(Object.entries(vetted).filter(([path, { to }]) => isStill(path, to))),
  }
  mkdirSync(join(folder, 'reading'), { recursive: true })
  writeFileSync(pathOf(folder, language), `${JSON.stringify(still, null, 2)}\n`)
}

/** Says in the file who did what. Only the kind and the day, because a page can have it. */
export function signed(file: LanguageFile, what: 'translated' | 'read', by: string, on: string): LanguageFile {
  const before = (file.byAi.by ?? []).filter((one) => one.what !== what || one.by !== by)
  return { ...file, byAi: { ...file.byAi, by: [...before, { what, by, on }] } }
}

export const FREE = 'a free AI'
export const SECOND = 'another free AI'
export const SARVAM = 'Sarvam'

const shown = (text: string | Forms) => (typeof text === 'string' ? text : Object.values(text).join(' / '))

/** For whoever ran it: what a person should read first. */
export function sayDoubts(say: (line: string) => void, { doubts, changed }: Notes): void {
  const all = Object.entries(doubts)
  const more = Object.keys(changed).length
  if (more > 0) say(`${String(more)} were changed after a doubt. They are under "changed", with why.`)
  if (all.length === 0) return
  say(`${String(all.length)} are in doubt. Have a person read these first:`)
  for (const [path, one] of all)
    say(`  ${path}: ${shown(one.to)}\n    ${one.doubts.map(({ why, better }) => `${why} ${better}`).join('\n    ')}`)
}
