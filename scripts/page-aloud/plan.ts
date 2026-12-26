import { createHash } from 'node:crypto'
import type { Language } from '@anvaya/shared'
import { sarvamPrices } from '../../api/src/integrations/sarvam'
import { nameOf, PAGE_PARTS } from '../../web/src/flows/page-aloud'
import type { AllPageWords, PagePart } from '../../web/src/flows/page-aloud'

/** By language and part: the fingerprint of the words that are said in the recording. */
export type Recordings = Partial<Record<string, Partial<Record<PagePart, string>>>>

export interface Piece {
  language: Language
  part: PagePart
  text: string
}

export const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex')

export const languagesIn = (words: AllPageWords) => Object.keys(words) as Language[]

/** One recording for each part, so one tap plays all of it. */
export const piecesIn = (words: AllPageWords, language: Language): Piece[] =>
  PAGE_PARTS.flatMap((part) => {
    const sentences = words[language]?.parts[part]
    return sentences ? [{ language, part, text: sentences.join(' ') }] : []
  })

const checkedPieces = (words: AllPageWords) =>
  languagesIn(words)
    .filter((language) => words[language]?.checked)
    .flatMap((language) => piecesIn(words, language))

export const charactersIn = (pieces: Piece[]) => pieces.reduce((sum, { text }) => sum + text.length, 0)
export const paiseFor = (pieces: Piece[]) => (charactersIn(pieces) * sarvamPrices.readAloudPerThousandCharacters) / 1000

/** What a fluent reader checked, and has no recording of the words as they are now. */
export const missingFrom = (words: AllPageWords, recordings: Recordings, files: string[]): Piece[] =>
  checkedPieces(words).filter(
    ({ language, part, text }) =>
      recordings[language]?.[part] !== fingerprint(text) || !files.includes(nameOf(language, part)),
  )

/** Every recording that doesn't say what the page says now. */
export function wrongWith(words: AllPageWords, recordings: Recordings, files: string[]): string[] {
  const now = new Map(checkedPieces(words).map(({ language, part, text }) => [nameOf(language, part), text]))
  const kept = new Map(
    Object.entries(recordings).flatMap(([language, parts = {}]) =>
      PAGE_PARTS.flatMap((part) => (parts[part] ? [[nameOf(language, part), parts[part]] as const] : [])),
    ),
  )
  return [...new Set([...kept.keys(), ...files])].flatMap((name) => {
    const text = now.get(name)
    if (!files.includes(name)) return [`${name} is in recordings.json, but not in the folder.`]
    if (!kept.has(name)) return [`${name} isn't in recordings.json.`]
    if (text === undefined) return [`${name} says words that nobody has checked, or that are gone. Delete it.`]
    if (kept.get(name) === fingerprint(text)) return []
    return [`The words of ${name} have changed. Delete it, or make it anew with npm run record-page.`]
  })
}
