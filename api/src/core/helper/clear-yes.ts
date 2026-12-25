import type { Language } from '@anvaya/shared'
import { plain } from './plain'

/**
 * All that counts as a yes or a no. A few words that can mean nothing else, so "okay" isn't here. A computer wrote them,
 * and somebody fluent should check each language.
 */
const ENGLISH = { yes: ['yes', 'yes please'], no: ['no', 'no thanks', 'no thank you'] }
const WORDS: Partial<Record<Language, { yes: string[]; no: string[] }>> = {
  'bn-IN': { yes: ['হ্যাঁ'], no: ['না'] },
  'gu-IN': { yes: ['હા'], no: ['ના'] },
  'hi-IN': { yes: ['हाँ', 'हां', 'जी हाँ', 'जी हां'], no: ['नहीं', 'जी नहीं'] },
  'kn-IN': { yes: ['ಹೌದು'], no: ['ಬೇಡ', 'ಇಲ್ಲ'] },
  'ml-IN': { yes: ['അതെ', 'അതേ'], no: ['വേണ്ട', 'അല്ല', 'ഇല്ല'] },
  'mr-IN': { yes: ['हो', 'होय'], no: ['नाही', 'नको'] },
  'pa-IN': { yes: ['ਹਾਂ', 'ਹਾਂ ਜੀ'], no: ['ਨਹੀਂ'] },
  'ta-IN': { yes: ['ஆம்', 'ஆமா', 'ஆமாம்'], no: ['இல்லை', 'வேண்டாம்', 'வேணாம்'] },
  'te-IN': { yes: ['అవును'], no: ['వద్దు', 'కాదు'] },
}

/** Null for anything that isn't a yes or a no and nothing else. Our own code decides this, never a model. */
export function clearAnswer(said: string, language: Language): 'yes' | 'no' | null {
  const words = plain(said)
  const isOneOf = (kind: 'yes' | 'no') =>
    [...ENGLISH[kind], ...(WORDS[language]?.[kind] ?? [])].some((one) => plain(one) === words)
  if (isOneOf('yes')) return 'yes'
  return isOneOf('no') ? 'no' : null
}
