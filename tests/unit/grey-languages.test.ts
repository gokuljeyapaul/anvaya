import { expect, it } from 'vitest'
import type { Language } from '@anvaya/shared'
import { firstLanguage, languageFor, languagesIn } from '../../web-grey/src/languages'

it.each([
  [['ta'], 'ta-IN'],
  [['de-DE', 'hi'], 'hi-IN'],
  [['en-US', 'ta-IN'], 'en-IN'],
  [['de'], 'en-IN'],
  [[], 'en-IN'],
])('a phone that speaks %o starts with %s', (phone, language) => {
  expect(languageFor(phone)).toBe(language)
})

const app = (language: Language, ...others: Language[]) => ({
  language,
  options: [language, ...others].map((one) => ({ language: one })),
})
it.each([
  ['the app is in Tamil', app('ta-IN', 'en-IN'), ['mr'], 'ta-IN'],
  ['the app is not in theirs yet', app('en-IN', 'ta-IN'), ['mr'], 'mr-IN'],
  ['they turned it to English themselves', app('en-IN', 'ta-IN'), ['ta'], 'en-IN'],
])('a form starts with what fits when %s', (_when, now, phone, language) => {
  expect(firstLanguage(now, phone)).toBe(language)
})

it('names each language by its own name first, and then in the language of the app', () => {
  const nameIn = (tag: string) => languagesIn(tag).find(({ value }) => value === 'hi-IN')?.name
  expect([nameIn('en-IN'), nameIn('ta-IN')]).toEqual(['हिन्दी · Hindi', 'हिन्दी · இந்தி'])
})
