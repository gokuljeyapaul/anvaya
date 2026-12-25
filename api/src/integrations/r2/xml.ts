const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** R2's answers are flat lists of plain values, so this is all the XML there is to read. */
export const allIn = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, 'gs'))].map(([, inside = '']) => inside)

export function textIn(xml: string, tag: string): string {
  const [inside] = allIn(xml, tag)
  if (inside === undefined) throw new Error('R2 left something out of its answer')
  return inside.replaceAll(
    /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi,
    (whole, decimal?: string, hex?: string, name?: string) => {
      if (decimal !== undefined) return String.fromCodePoint(Number(decimal))
      return hex === undefined ? (NAMED[name ?? ''] ?? whole) : String.fromCodePoint(parseInt(hex, 16))
    },
  )
}

export const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
