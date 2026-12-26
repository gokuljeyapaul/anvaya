/** Nothing shows, so a name or an address after it is only text. */
const BREAK = '\u200b'

/**
 * What somebody else wrote, as text in one line that calls nobody, links nowhere and formats nothing.
 * @param {unknown} text
 * @param {number} [most]
 */
export function plain(text, most = 300) {
  const line = String(text ?? '')
    .replaceAll(/<!--[^]*?(?:-->|$)/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replaceAll(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
  const short = line.length > most ? `${line.slice(0, most).trimEnd()}…` : line
  return short
    .replaceAll(/[\\`*_{}[\]<>()#+!|~&-]/g, String.raw`\$&`)
    .replaceAll(/@|#|:(?=\/\/)|\bwww(?=\.)/gi, `$&${BREAK}`)
}
