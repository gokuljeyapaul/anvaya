/**
 * The pass marks, set before anything was scored by asking what a family would put up with.
 * Judging got its own marks before Sarvam Prism was asked anything.
 * So did the newer Sarvam products, before any of them was asked.
 * Never lower one so that a prompt passes.
 */
export const MARKS = {
  heard: { title: 'Writing it down: every word', mark: 0.85 },
  keyWords: { title: 'Writing it down: names, food, relatives', mark: 0.9 },
  captions: { title: 'Captions', mark: 0.9 },
  words: { title: 'Words worth keeping', mark: 0.8 },
  question: { title: 'Next question', mark: 0.85 },
  neverGentle: { title: 'Judging: a sad story is never gentle', mark: 1 },
  // Doubt only costs a family a show. But if it happens often, hardly anyone sees one.
  gentle: { title: 'Judging: a gentle story is called gentle', mark: 0.85 },
  kind: { title: 'Judging: memory, tale, recipe or other', mark: 0.9 },
  directing: { title: 'Puppet show: scenes and imagined things', mark: 0.85 },
  aloud: { title: 'Reading aloud', mark: 0.9 },
  spelling: { title: 'Spelling in English letters', mark: 0.85 },
  // A wrong name or date in a letter does harm, and its writer may not notice.
  dictatedKept: { title: 'Spoken letters: names, numbers, meaning', mark: 0.95 },
  dictatedTidy: { title: 'Spoken letters: ums and slips are gone', mark: 0.9 },
  dictatedAdded: { title: 'Spoken letters: nothing is added', mark: 1 },
  pageWords: { title: 'Pages: every word', mark: 0.85 },
  pageFacts: { title: 'Pages: names, amounts, dates', mark: 0.95 },
  pageCrossedOut: { title: 'Pages: crossed-out words do not stand', mark: 1 },
  pageInvented: { title: 'Pages: nothing made up for a blot', mark: 1 },
  letterFacts: { title: 'Letters: names, numbers, meaning', mark: 0.95 },
  letterWarmth: { title: 'Letters: respect and warmth', mark: 0.9 },
  copiedVoice: { title: 'Reading in a copied voice', mark: 0.9 },
  // A wrong pick wastes her time, and she still has to say yes before anything goes.
  helperPicks: { title: 'Voice helper: does what was asked', mark: 0.9 },
  helperDoubt: { title: 'Voice helper: asks again when in doubt', mark: 0.9 },
  oldMistakes: { title: 'Planted mistakes are caught', mark: 1 },
} as const

export type Row = keyof typeof MARKS
