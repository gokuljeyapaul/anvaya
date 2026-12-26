import type { Language } from '@anvaya/shared'
import data from '../copy/answer-page/words.json'

/** What the page behind a private link says, one after the other. `see` is `open` for a question without any sound. */
export const PAGE_PARTS = ['open', 'see', 'talk', 'ask_ai', 'thanks'] as const
export type PagePart = (typeof PAGE_PARTS)[number]

export interface PageWords {
  /** The day a fluent reader checked all of it. Null until then, and again once a word changes. */
  checked: string | null
  /** On the button. */
  hear: string | null
  /** Beside the button. */
  byAi: string | null
  parts: Record<PagePart, string[] | null>
}
export type AllPageWords = Partial<Record<Language, PageWords>>
export const PAGE_WORDS: AllPageWords = data

export interface PageSounds {
  words: AllPageWords
  /** Where each recording is, by `nameOf`. */
  addresses: Partial<Record<string, string>>
}

/** Words in `language`, so set `lang` on them. */
export interface PageToHear {
  language: Language
  hear: string
  byAi: string
}

export const nameOf = (language: string, part: PagePart) => `${language}.${part}.mp3`

/** Null unless a fluent reader checked the words and there is a recording. Never another language in its place. */
export function findPage(
  { words, addresses }: PageSounds,
  language: Language,
  part: PagePart,
): (PageToHear & { url: string }) | null {
  const said = words[language]
  const url = addresses[nameOf(language, part)]
  if (!said?.checked || !said.parts[part] || !said.hear || !said.byAi || !url) return null
  return { language, hear: said.hear, byAi: said.byAi, url }
}
