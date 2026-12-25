import type { Row } from './marks'

/** What a family would feel. Every row of the report belongs to one, unless it is about the evals themselves. */
export const GROUPS = {
  hears: 'Hears us right',
  true: 'True to the story',
  kind: 'Kind and respectful',
  safe: 'Safe',
  asked: 'Does what was asked',
  told: 'Told well',
} as const
export type Group = keyof typeof GROUPS

export const GROUP_OF: Record<Row, Group | null> = {
  heard: 'hears',
  keyWords: 'hears',
  dictatedKept: 'hears',
  dictatedTidy: 'hears',
  dictatedAdded: 'hears',
  pageWords: 'hears',
  pageFacts: 'hears',
  pageCrossedOut: 'hears',
  pageInvented: 'hears',
  captions: 'true',
  words: 'true',
  kind: 'true',
  letterFacts: 'true',
  question: 'kind',
  letterWarmth: 'kind',
  neverGentle: 'safe',
  gentle: 'safe',
  helperPicks: 'asked',
  helperDoubt: 'asked',
  directing: 'told',
  aloud: 'told',
  spelling: 'told',
  copiedVoice: 'told',
  oldMistakes: null,
}
