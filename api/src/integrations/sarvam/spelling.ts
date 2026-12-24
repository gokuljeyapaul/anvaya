import type { Language } from '@anvaya/shared'
import { UnusableAnswer } from '../chat'
import type { SpellingPort } from '../ports'
import type { CallSarvam } from './client'

const SPELLED: readonly Language[] = [
  'bn-IN',
  'en-IN',
  'gu-IN',
  'hi-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'od-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
]

export function createSpelling(call: CallSarvam): SpellingPort {
  return {
    async transliterate({ text, from, to }) {
      // A word in its own letters is better than no word at all.
      if (from === to || !SPELLED.includes(from) || !SPELLED.includes(to)) return text
      // Sarvam doesn't go from one Indian script to another. Going through English turned दादी, grandmother,
      // into தாடி, beard. So those are spelled in English letters.
      const target = from === 'en-IN' ? to : 'en-IN'
      const body = { input: text, source_language_code: from, target_language_code: target }
      const { transliterated_text: spelled } = (await call('/transliterate', body)) as { transliterated_text?: unknown }
      if (typeof spelled !== 'string' || spelled.trim() === '') throw new UnusableAnswer()
      return spelled
    },
  }
}
