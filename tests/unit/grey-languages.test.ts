import { expect, it } from 'vitest'
import { languageFor } from '../../web-grey/src/languages'

it.each([
  [['ta'], 'ta-IN'],
  [['de-DE', 'hi'], 'hi-IN'],
  [['en-US', 'ta-IN'], 'en-IN'],
  [['de'], 'en-IN'],
  [[], 'en-IN'],
])('a phone that speaks %o starts with %s', (phone, language) => {
  expect(languageFor(phone)).toBe(language)
})
