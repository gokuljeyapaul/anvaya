import type { Language } from '@anvaya/shared'

/**
 * Every language the app may be in, by its own name. None is written from right to left yet: that turns whole pages
 * around, which no design has been tried with.
 */
export const OWN_NAMES: Partial<Record<Language, string>> = {
  'en-IN': 'English',
  'ta-IN': 'தமிழ்',
  'hi-IN': 'हिन्दी',
  'te-IN': 'తెలుగు',
  'kn-IN': 'ಕನ್ನಡ',
  'ml-IN': 'മലയാളം',
}

/** For `lang`, `Intl` and nothing else. We say "od" for Odia, as Sarvam does, and the rest of the world says "or". */
export const tagOf = (language: Language) => language.replace(/^od-/u, 'or-')

const FROM_THE_RIGHT: readonly string[] = ['ks', 'sd', 'ur'] satisfies string[]
export const directionOf = (tag: string) => (FROM_THE_RIGHT.includes(baseOf(tag)) ? 'rtl' : 'ltr')

const baseOf = (tag: string) => tag.split('-')[0]?.toLowerCase() ?? ''

/** The first of the phone's languages that is among `ours`. */
export function firstOf(phone: readonly string[], ours: readonly Language[]): Language | null {
  for (const wanted of phone) {
    const found = ours.find((language) => baseOf(tagOf(language)) === baseOf(wanted))
    if (found) return found
  }
  return null
}

/** The name of a country in the language of the sentence it goes into. For `say`. */
export const countryIn = (country: string) => (tag: string) =>
  new Intl.DisplayNames(tag, { type: 'region' }).of(country) ?? country
