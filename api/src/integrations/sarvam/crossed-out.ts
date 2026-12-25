/** Something in brackets, with none inside. Empty ones are left, as they may be a box to tick. */
const MARKED = /\[\s*[^\s[\]][^[\]]*\]/gu
/** One or more in a row, with the space around them, and any mark that belongs to the word before. */
const RUN = /\s*(?:\[\s*[^\s[\]][^[\]]*\]\s*)+([.,;:!?।)]?)/gu

/** Document AI puts a crossed-out word in square brackets. Its docs don't say so, so the writer is asked. */
export function withoutCrossedOut(page: string): { text: string; doubtful: string[] } {
  // One bracket too many, and nobody knows what belongs together.
  if (/[[\]]/u.test(page.replaceAll(/\[[^[\]]*\]/gu, ''))) return { text: page, doubtful: [] }
  return {
    text: page.replaceAll(RUN, (run: string, mark: string) => gapIn(run, mark) + mark).trim(),
    doubtful: Array.from(page.matchAll(MARKED), ([word]) => word.slice(1, -1).trim()),
  }
}

/** The widest space in the run, so that a line or a paragraph still ends where it did. */
function gapIn(run: string, mark: string): string {
  const gaps = run.slice(0, run.length - mark.length).split(MARKED)
  const gap = gaps.reduce((widest, one) => (width(one) > width(widest) ? one : widest))
  return mark !== '' && width(gap) === 1 ? '' : gap
}

/** Lines count most, then the tab between two cells of a table. */
function width(gap: string): number {
  if (gap.includes('\n')) return gap.split('\n').length + 1
  if (gap.includes('\t')) return 2
  return gap === '' ? 0 : 1
}
