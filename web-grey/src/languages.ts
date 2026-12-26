import { Language } from '@anvaya/shared'

const inEnglish = new Intl.DisplayNames(['en'], { type: 'language' })

const nameOf = (code: string): string => {
  const [short = code] = code.split('-')
  const name = inEnglish.of(short) ?? short
  // Its own name first, for whoever reads only that. Not every phone knows it.
  const own = new Intl.DisplayNames([short], { type: 'language' }).of(short) ?? name
  return own === name ? name : `${own} · ${name}`
}

export const LANGUAGES = Language.options
  .map((code) => ({ code, name: nameOf(code), order: inEnglish.of(code.split('-')[0] ?? code) ?? code }))
  .toSorted((a, b) => a.order.localeCompare(b.order))

/** The first of the phone's languages that Anvaya knows, or else English. */
export function languageFor(phone: readonly string[]): Language {
  for (const wanted of phone) {
    const found = Language.options.find((code) => code.split('-')[0] === wanted.split('-')[0]?.toLowerCase())
    if (found) return found
  }
  return 'en-IN'
}
