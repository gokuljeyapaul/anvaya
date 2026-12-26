import { Language } from '@anvaya/shared'

const nameOf = (code: string, tag: string): string => {
  const [short = code] = code.split('-')
  const name = new Intl.DisplayNames([tag, 'en'], { type: 'language' }).of(short) ?? short
  // Its own name first, for whoever reads only that. Not every phone knows it.
  const own = new Intl.DisplayNames([short], { type: 'language' }).of(short) ?? name
  return own === name ? name : `${own} · ${name}`
}

/** All that somebody can read their stories in, named in the language of the app too. */
export const languagesIn = (tag: string) =>
  Language.options
    .map((code) => ({ value: code, name: nameOf(code, tag), order: nameOf(code, 'en').split(' · ').at(-1) ?? code }))
    .toSorted((a, b) => a.order.localeCompare(b.order))

/** The first of the phone's languages that Anvaya knows, or else English. */
export function languageFor(phone: readonly string[]): Language {
  for (const wanted of phone) {
    const found = Language.options.find((code) => code.split('-')[0] === wanted.split('-')[0]?.toLowerCase())
    if (found) return found
  }
  return 'en-IN'
}

/** What a form starts with: the language of the app, unless that is English only because the app isn't in theirs yet. */
export function firstLanguage(
  app: { language: Language; options: { language: Language }[] },
  phone: readonly string[],
): Language {
  const theirs = languageFor(phone)
  const isOffered = app.options.some(({ language }) => language === theirs)
  return app.language !== 'en-IN' || isOffered ? app.language : theirs
}
