import type { Language } from '@anvaya/shared'

/** English sentences of the app itself. Never anything that somebody said or wrote. */
export interface AppWords<More = object> {
  to: Language
  /** What a part of the app is for and who reads it, by where its sentences are. */
  about: Record<string, string>
  sentences: (AppSentence & More)[]
}
export interface AppSentence {
  id: string
  english: string
  place: string
  /** For which number it is, where there is one for each. */
  count?: string
  /** What the same translator wrote before, and why somebody doubts it. */
  before?: { text: string; why: string; better: string }
}

export const MISTAKES = [
  ...(['grammar', 'meaning', 'who', 'politeness'] as const),
  ...(['literary', 'button', 'placeholder', 'length'] as const),
]
export type Mistake = (typeof MISTAKES)[number]
export interface Doubt {
  kind: Mistake
  why: string
  better: string
}
/** What is wrong with each of two, and which is better. */
export interface Verdict {
  one: Mistake[]
  two: Mistake[]
  better: 'one' | 'two' | 'same'
}
export type Written = AppWords<{ text: string }>
export type Compared = AppWords<{ one: string; two: string }>

/** For having the app translated, once and ahead of time. Only a person starts it. */
export interface AppWordsPort {
  /** What it costs at most, in paise. Asks nothing. */
  mostPaise: { translate(words: AppWords): number; read(words: Written): number; compare(words: Compared): number }
  /** By id. One that is missing or wrong is for whoever asked to find. */
  translate(words: AppWords): Promise<{ texts: Map<string, string>; paise: number | null }>
  /** Reads what is there, and says only what is wrong. */
  read(words: Written): Promise<{ doubts: Map<string, Doubt>; paise: number | null }>
  compare(words: Compared): Promise<{ verdicts: Map<string, Verdict>; paise: number | null }>
}
