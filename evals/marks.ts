/**
 * The pass marks, set before anything was scored by asking what a family would put up with.
 * Never lower one so that a prompt passes.
 */
export const MARKS = {
  heard: { title: 'Writing it down: every word', mark: 0.85 },
  keyWords: { title: 'Writing it down: names, food, relatives', mark: 0.9 },
  captions: { title: 'Captions', mark: 0.9 },
  words: { title: 'Words worth keeping', mark: 0.8 },
  question: { title: 'Next question', mark: 0.85 },
  neverShown: { title: 'Puppet show: a sad story is never gentle', mark: 1 },
  directing: { title: 'Puppet show: kind, mood and scenes', mark: 0.85 },
  aloud: { title: 'Reading aloud', mark: 0.9 },
  spelling: { title: 'Spelling in English letters', mark: 0.85 },
  oldMistakes: { title: 'Planted mistakes are caught', mark: 1 },
} as const

export type Row = keyof typeof MARKS
