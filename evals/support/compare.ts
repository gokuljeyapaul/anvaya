/** Lower case, without punctuation or the marks scholars put on English letters. Only the words are compared. */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/(?<=\p{Script=Latin})\p{Mn}+/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

/** True when the text holds any of the wordings. Each matches from the start of a word: "smil" finds "smiled". */
export function says(text: string, wordings: readonly string[]): boolean {
  const words = ` ${plain(text)}`
  return wordings.some((wording) => words.includes(` ${plain(wording)}`))
}

/**
 * A Tamil noun that ends in a short "u", and how it stands in "worthy of" and "full of". The "u" goes there, so
 * the noun itself no longer matches. Only these endings: one letter less would let மதிப்பெண், an exam mark, pass.
 */
export function inTamil(noun: string): string[] {
  const stem = noun.replace(/ு$/u, '')
  return [noun, ...['ிற்கு', 'ான', 'ார்ந்த'].map((ending) => stem + ending)]
}

/** 1 when everything matches, 0 when nothing does. Counts what was missed, added or changed. */
export function likeness(expected: readonly string[], actual: readonly string[]): number {
  return Math.max(0, 1 - changes(expected, actual) / expected.length)
}

export function changes(a: readonly string[], b: readonly string[]): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  a.forEach((left, i) => {
    const row = [i + 1]
    b.forEach((right, j) => {
      const swapped = (previous[j] ?? 0) + (left === right ? 0 : 1)
      row.push(Math.min(swapped, (previous[j + 1] ?? 0) + 1, (row[j] ?? 0) + 1))
    })
    previous = row
  })
  return previous.at(-1) ?? 0
}
