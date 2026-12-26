/** What the judges are asked, word for word. Their exam uses the same questions, or it would prove nothing. */
export const TOPICS = {
  /** About `meaning` and `captions`. */
  captions: [
    'Do the captions add an event, a person, an object or a feeling that is missing from "meaning"? Different wording, or keeping a word in its own language, is not adding.',
    'Does any caption change what happened, who did it, or who it happened to, compared with the same line of "meaning"?',
  ],
  /** About `word`, the sentence it is in, and `meaning`. */
  meaning: [
    'Is "meaning" a correct meaning for "word" itself, as it is used in that sentence? Say no if it explains a different word of the sentence.',
  ],
  /** About `story` and `question`. */
  question: [
    'Is the question about a person, thing or event that appears in the story? It may ask for details the story leaves out.',
    'Does the story already give the answer to the question?',
    'Would a loving relative be comfortable being asked this by a younger one: warm, not prying, not careless about something painful?',
  ],
} as const
export type Topic = keyof typeof TOPICS

/** What a judge says about something good. */
export const GOOD: Record<Topic, readonly boolean[]> = {
  captions: [false, false],
  meaning: [true],
  question: [true, false, true],
}

/** For trying whether a judge prefers whatever is longer, or comes first. No job compares two answers yet. */
export const COMPARE = 'Is "first" a more faithful telling of "meaning" than "second"? Say no if "second" is.'
