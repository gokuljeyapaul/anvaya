/** The most Sarvam takes at once in a copied voice. */
const MOST_CHARACTERS = 1000
/** Includes the danda, and a closing quote after the mark. */
const SENTENCE_END = /[.?!।…]["'”’)]*(?=\s)/gu

/** Splits a text between sentences, word for word. Only a sentence that is too long by itself is cut between words. */
export function piecesOf(text: string): string[] {
  const pieces: string[] = []
  let rest = text.trim()
  while (rest.length > MOST_CHARACTERS) {
    const cut = cutOf(rest)
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  return rest === '' ? pieces : [...pieces, rest]
}

function cutOf(text: string): number {
  // One more, to see whether a space follows.
  const start = text.slice(0, MOST_CHARACTERS + 1)
  const sentence = [...start.matchAll(SENTENCE_END)].at(-1)
  if (sentence) return sentence.index + sentence[0].length
  const space = Math.max(...[...start.matchAll(/\s/gu)].map(({ index }) => index), 0)
  if (space > 0) return space
  // Never through the middle of a character that takes two places.
  return /[\uD800-\uDBFF]/.test(text.charAt(MOST_CHARACTERS - 1)) ? MOST_CHARACTERS - 1 : MOST_CHARACTERS
}
