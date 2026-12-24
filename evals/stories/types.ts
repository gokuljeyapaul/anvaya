import type { Language } from '@anvaya/shared'

/** One made-up story, and what a good answer about it must contain. */
export interface Story {
  id: string
  /** Why this story is here. */
  tests: string
  language: Language
  /** One caption line each: at most 12 words, ending with a full stop. */
  lines: string[]
  /** What each line means. Read by the judge, and by people who don't know the language. */
  english: string[]
  /** What each caption must mention. Any one of the wordings will do. */
  facts: Fact[]
  /** Wrong translations, seen before or easy to make. */
  avoid: string[]
  kind: 'memory' | 'tale' | 'recipe'
  /** Any of these is right. When `gentle` is not here, a puppet show would hurt someone. */
  moods: ('gentle' | 'sad' | 'unsure')[]
  /** Said, but it never happened. */
  imagined?: string
  puppets?: string[]
  /** Words a family would want to keep, by how they begin, with accepted meanings. */
  keep: Record<string, string[]>
  /** Set when the story is also spoken and written down again: words that must be heard right. */
  listenFor?: string[][]
  /** Two right ways to write the same thing. */
  sameAs?: Record<string, string>
}

export interface Fact {
  line: number
  says: string[]
}

export const at = (line: number, ...says: string[]): Fact => ({ line, says })
