const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** One line for each row, with a tab between two cells. Adds no words or marks of its own. */
export function wordsInTable(html: string): string {
  return html
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/<\/t[dh]>/giu, '\t')
    .replaceAll(/<\/tr>/giu, '\n')
    .replaceAll(/<[^>]*>/gu, ' ')
    .split('\n')
    .map((row) => row.split('\t').map(tidied).filter(Boolean).join('\t'))
    .filter(Boolean)
    .join('\n')
}

const tidied = (cell: string) => decoded(cell).replaceAll(/\s+/gu, ' ').trim()

/** In one pass, so "&amp;lt;" becomes "&lt;" and no further. */
function decoded(text: string): string {
  return text.replaceAll(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/giu, (whole, decimal, hex, name) => {
    if (typeof name === 'string') return NAMED[name] ?? whole
    const code = typeof hex === 'string' ? parseInt(hex, 16) : Number(decimal)
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}
