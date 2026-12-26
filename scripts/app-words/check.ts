import type { Language } from '@anvaya/shared'
import type { Forms } from '../../web/src/flows/say'

/**
 * What a design forgot to mark with `byPeople`. In doubt it stays English, because a wrong word about help, consent,
 * harm, privacy, reporting or children can hurt somebody.
 */
const FOR_PEOPLE = new RegExp(
  [
    ...['harm', 'helpline', 'abuse', 'consent', 'privacy', 'emergency', 'report(?:s|ed|ing)?\\b', 'child(?:ren)?\\b'],
    ...['help\\b', 'alone with', 'in danger', 'agree\\b', 'may (?:ai|anvaya)\\b', 'yes, it may\\b', 'say no\\b'],
    ...['safe to share', 'stays with you', 'held\\b', '(?:is|being) checked', "can't check", 'said about ai'],
  ]
    .map((words) => `\\b${words}`)
    .join('|'),
  'iu',
)
export const isForPeopleOnly = (english: string) => FOR_PEOPLE.test(english)

/** The languages we can check an answer in. Also those it may be asked for. */
const LETTERS: Partial<Record<string, RegExp>> = {
  'ta-IN': /\p{Script_Extensions=Tamil}/u,
  'hi-IN': /\p{Script_Extensions=Devanagari}/u,
  'te-IN': /\p{Script_Extensions=Telugu}/u,
  'kn-IN': /\p{Script_Extensions=Kannada}/u,
  'ml-IN': /\p{Script_Extensions=Malayalam}/u,
}
export const CAN_BE_CHECKED = Object.keys(LETTERS)

/** The language somebody asked for, or undefined after saying which there are. */
export function languageIn(needs: { language: string | undefined; say: (line: string) => void }): Language | undefined {
  const found = CAN_BE_CHECKED.find((one) => one === needs.language) as Language | undefined
  if (!found) needs.say(`Say one of these languages: ${CAN_BE_CHECKED.join(', ')}.`)
  return found
}
export const OUR_NAME = 'Anvaya'
const STAYS_LATIN = /\b(?:Anvaya|AI)\b/gu
const PLACE = /\{[^{}]*\}/gu
/** Marks of a web page, an address, and signs nobody sees. Two of those join letters in Indian scripts, and are fine. */
const ODD = /[<>*_`\\]|:\/\/|(?![\u200c\u200d])\p{C}/u

/** Why a translation can't be right, or null. That it is good only a reader can say. */
export function wrongWithSentence(
  english: string,
  to: string,
  language: string,
  mayLeaveOut: string[] = [],
): string | null {
  const letters = LETTERS[language]
  if (!letters) return 'nobody can check this language'
  const [needs, has] = [placesIn(english, mayLeaveOut), placesIn(to, mayLeaveOut)]
  if (needs !== has) return `it needs ${needs || 'no curly brackets'}, and has ${has || 'none'}`
  const gone = mustStay(english).find((word) => !mustStay(to).includes(word))
  if (gone) return `${gone} is gone`
  return wrongLetters(to, letters) ?? (isTooLong(english, to) ? 'it is far longer than the English' : null)
}

function wrongLetters(to: string, letters: RegExp): string | null {
  if (ODD.test(to)) return 'it has signs that belong in no sentence'
  const written = [
    ...to
      .replaceAll(PLACE, '')
      .replaceAll(STAYS_LATIN, '')
      .matchAll(/[\p{L}\p{M}]/gu),
  ].map(([one]) => one)
  const other = written.find((letter) => !letters.test(letter))
  if (other) return `${other} is not a letter of this language`
  return written.length === 0 ? 'nothing is translated' : null
}

const placesIn = (text: string, without: string[] = []) =>
  (text.match(PLACE) ?? [])
    .filter((place) => !without.includes(place))
    .toSorted()
    .join(' ')
const mustStay = (text: string): string[] => text.replaceAll(PLACE, '').match(/\d+|\bAnvaya\b/gu) ?? []
const lengthOf = (text: string) => [...new Intl.Segmenter().segment(text)].length
const isTooLong = (english: string, to: string) => lengthOf(to) > lengthOf(english) * 2 + 12

/** The same for a sentence that has a form for each number. */
export function wrongWithForms(english: string | Forms, to: string | Forms, language: string): string | null {
  if (typeof english === 'string' && typeof to === 'string') return wrongWithSentence(english, to, language)
  if (typeof english === 'string' || typeof to === 'string') return 'one of the two has a form for each number'
  const forms = formsIn(language)
  if (Object.keys(to).toSorted().join() !== forms.toSorted().join()) return `it needs the forms ${forms.join(' and ')}`
  for (const form of forms) {
    // "Only you" needs no number in any language.
    const why = wrongWithSentence(formOf(english, form), formOf(to, form), language, form === 'one' ? ['{count}'] : [])
    if (why) return why
  }
  return null
}

export const formsIn = (language: string) => new Intl.PluralRules(language).resolvedOptions().pluralCategories
export const formOf = (forms: Forms, form: Intl.LDMLPluralRule) => forms[form] ?? forms.other
