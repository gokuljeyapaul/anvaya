/** @typedef {{ n: number, says: string, from: number, to: number }} Line times are in milliseconds, and only a title has the number 0 */

const LEAST_MS = 2200
const MOST_MS = 6500
const MS_A_WORD = 330

/** How long somebody needs to read this calmly. @param {string} says */
export const readingTime = (says) =>
  Math.min(MOST_MS, Math.max(LEAST_MS, 900 + says.trim().split(/\s+/).length * MS_A_WORD))

/** The numbered words as a file, which is later read out for the last film. @param {Line[]} lines */
export function toVtt(lines) {
  const cues = lines.map(
    ({ n, says, from, to }, i) =>
      `\n${String(i + 1)}\n${clock(from)} --> ${clock(to)}\n${n === 0 ? '' : `${String(n)}. `}${safe(says)}\n`,
  )
  return `WEBVTT\n${cues.join('')}`
}

/** Without a line of its own, and without anything a player would read as more than words. @param {string} says */
const safe = (says) =>
  says.replaceAll(/\s+/g, ' ').trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** @param {number} ms */
function clock(ms) {
  const whole = Math.round(ms)
  const parts = [Math.floor(whole / 3_600_000), Math.floor(whole / 60_000) % 60, Math.floor(whole / 1000) % 60]
  return `${parts.map((part) => String(part).padStart(2, '0')).join(':')}.${String(whole % 1000).padStart(3, '0')}`
}

/**
 * The lines of films that are shown one after the other.
 *
 * @param {{ length: number, lines: Line[] }[]} films
 */
export function together(films) {
  let begins = 0
  return films.flatMap(({ length, lines }) => {
    const mine = begins
    begins += length
    return lines.map((line) => ({ ...line, from: line.from + mine, to: line.to + mine }))
  })
}

/**
 * Where a moment is in the film once the long waits are cut out of it.
 *
 * @param {{ from: number, to: number }[]} waits in order, and apart from each other
 * @returns {(moment: number) => number}
 */
export const withoutWaits = (waits) => (moment) =>
  waits.reduce((at, { from, to }) => at - Math.max(0, Math.min(moment, to) - from), moment)
