import { Language } from '@anvaya/shared'

const NAMES = new Intl.DisplayNames('en', { type: 'language', fallback: 'code' })

/** "Tamil", for ta-IN. */
export const nameOf = (language: Language): string => NAMES.of(language.split('-')[0] ?? language) ?? language

/** From its code or its name, however it is written. */
export const languageCalled = (word: string): Language | undefined =>
  Language.options.find((code) => [code, nameOf(code)].some((name) => name.toLowerCase() === word.toLowerCase()))
