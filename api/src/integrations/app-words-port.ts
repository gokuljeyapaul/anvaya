import type { Language } from '@anvaya/shared'

/** English sentences of the app itself. Never anything that somebody said or wrote. */
export interface AppWords {
  to: Language
  /** What a part of the app is for and who reads it, by where its sentences are. */
  about: Record<string, string>
  /** `count` says for which number a sentence is, where there is one for each. */
  sentences: { id: string; english: string; place: string; count?: string }[]
}

/** For having the app translated, once and ahead of time. Only a person starts it. */
export interface AppWordsPort {
  /** What it costs at most, in paise. Asks nothing. */
  mostPaise(words: AppWords): number
  /** By id. One that is missing or wrong is for whoever asked to find. */
  translate(words: AppWords): Promise<{ texts: Map<string, string>; paise: number | null }>
}
