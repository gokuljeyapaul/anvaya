import type { Language } from '@anvaya/shared'
import type { AppWords, Written } from '../../api/src/integrations/app-words-port'
import type { Forms } from '../../web/src/flows/say'
import { isSame } from '../../web/src/flows/words'
import type { LanguageFile, Sentence, Translated } from '../../web/src/flows/words'
import { formOf, formsIn, isForPeopleOnly, OUR_NAME } from './check'

/** One English sentence, once, however often the app says it. */
export interface Wanted {
  text: string | Forms
  places: string[]
}
export const SENTENCES_AT_ONCE = 20

export const textsOf = (text: string | Forms) => (typeof text === 'string' ? [text] : Object.values(text))
const MARKS = /\{\w+\}/gu
const saysSomething = ({ text }: Sentence) =>
  textsOf(text).some((one) => /\p{L}/u.test(one.replaceAll(MARKS, '')) && one !== OUR_NAME)

export const forgotten = (sentences: Sentence[]) =>
  sentences.filter((one) => !one.isForPeople && textsOf(one.text).some(isForPeopleOnly))
const forMachine = (sentences: Sentence[]) =>
  sentences.filter((one) => !one.isForPeople && saysSomething(one) && !textsOf(one.text).some(isForPeopleOnly))

type Kept = [Sentence, Translated | null][]

const wordsIn = (text: string) => text.replaceAll(MARKS, '').match(/[\p{L}\p{M}\d'’]+/gu)?.length ?? 0
/** "Open" is a button or a shop, so what it says elsewhere may be wrong here. */
const isOneWord = (text: string | Forms) => textsOf(text).every((one) => wordsIn(one) < 2)

interface Source extends Translated {
  isHere: boolean
  isSamePlace: boolean
}

/** Each place that says the same, with the best first: one that a person read, then the same place, then this design. */
function sourcesOf({ path, text }: Sentence, own: LanguageFile, others: LanguageFile[]): Source[] {
  return [own, ...others]
    .flatMap(({ byAi }) =>
      Object.entries(byAi.sentences)
        .filter(([, one]) => one.to !== null && isSame(one.en, text))
        .map(([at, one]): Source => {
          const mark = one.unread ? { unread: true as const } : {}
          return { en: text, to: one.to, ...mark, isHere: byAi === own.byAi, isSamePlace: at === path }
        }),
    )
    .filter(({ isHere, isSamePlace }) => isHere || isSamePlace || !isOneWord(text))
    .toSorted(
      (one, other) =>
        Number(one.unread ?? false) - Number(other.unread ?? false) ||
        Number(other.isSamePlace) - Number(one.isSamePlace) ||
        Number(other.isHere) - Number(one.isHere),
    )
}

/** What is there already for each sentence. This design's own stays, because a person may have corrected it. */
function kept(sentences: Sentence[], own: LanguageFile, others: LanguageFile[]): Kept {
  return forMachine(sentences).map((one) => {
    const all = sourcesOf(one, own, others)
    const best = all.find(({ isHere, isSamePlace }) => isHere && isSamePlace) ?? all[0]
    if (!best) return [one, null]
    const { en, to, unread, isSamePlace } = best
    // Read in another place is not yet read in this one.
    return [one, { en, to, ...((unread === true || !isSamePlace) && { unread: true }) }]
  })
}

export function missingFrom(sentences: Sentence[], file: LanguageFile, others: LanguageFile[] = []): Wanted[] {
  const wanted = new Map<string, Wanted>()
  for (const [{ text, path }, there] of kept(sentences, file, others)) {
    if (there) continue
    const key = JSON.stringify(text)
    const before = wanted.get(key)
    if (before) before.places.push(path)
    else wanted.set(key, { text, places: [path] })
  }
  return [...wanted.values()]
}

/** The file as it should be: what was made is added, and what the app no longer says is gone. */
export function withMade(
  sentences: Sentence[],
  file: LanguageFile,
  made: Pick<Translated, 'en' | 'to'>[],
  others: LanguageFile[] = [],
): LanguageFile {
  const byAi = Object.fromEntries(
    kept(sentences, file, others).flatMap(([{ path, text }, there]): [string, Translated][] => {
      if (there) return [[path, there]]
      const found = made.find(({ en }) => isSame(en, text))
      return found ? [[path, { en: text, to: found.to, unread: true }]] : []
    }),
  )
  const empty = sentences
    .filter((one) => one.isForPeople && saysSomething(one))
    .map(({ path, text }): [string, Translated] => [path, { en: text, to: null }])
  return {
    language: file.language,
    byAi: { ...file.byAi, sentences: byAi },
    // Whatever people wrote stays, also when the English has changed since. It just isn't shown then.
    byPeople: { ...file.byPeople, sentences: { ...Object.fromEntries(empty), ...file.byPeople.sentences } },
  }
}

/** Somebody wrote the day after a first reading and left the marks, so that all of it stays English. */
export function hasOnlyMarks({ byAi: { checked, sentences } }: Pick<LanguageFile, 'byAi'>): boolean {
  const all = Object.values(sentences)
  return checked !== null && all.length > 0 && all.every(({ unread }) => unread)
}

/** What people have to write, or again because the English changed. */
export const forPeopleToWrite = (sentences: Sentence[], { byPeople }: LanguageFile) =>
  sentences.filter((one) => {
    const there = byPeople.sentences[one.path]
    return one.isForPeople && saysSomething(one) && !(there?.to && isSame(there.en, one.text))
  })

export const batchesOf = <T>(all: T[], atOnce = SENTENCES_AT_ONCE): T[][] =>
  Array.from({ length: Math.ceil(all.length / atOnce) }, (_, n) => all.slice(n * atOnce, (n + 1) * atOnce))

const NO_FORM = 'text'
const idOf = (at: number, form: string) => `${String(at)}.${form}`
/** Which one of a batch it is, and which form of it. */
export function idsOf(id: string) {
  const [at = '', form = NO_FORM] = id.split('.')
  return { at: Number(at), form }
}

/** With only those notes that are about something in it. */
export function asked(batch: Wanted[], notes: Record<string, string>, to: Language): AppWords {
  const places = batch.flatMap((one) => one.places)
  const about = Object.entries(notes).filter(([part]) => places.some((place) => `${place}.`.startsWith(`${part}.`)))
  return {
    to,
    about: Object.fromEntries(about),
    sentences: batch.flatMap(({ text, places: [place = ''] }, at) =>
      typeof text === 'string'
        ? [{ id: idOf(at, NO_FORM), english: text, place }]
        : formsIn(to).map((count) => ({ id: idOf(at, count), english: formOf(text, count), place, count })),
    ),
  }
}

/** The same with what stands there now, one for each of the batch. */
export const withText = ({ sentences, ...words }: AppWords, texts: (string | Forms)[]): Written => ({
  ...words,
  sentences: sentences.map((one) => {
    const text = texts[idsOf(one.id).at] ?? ''
    return { ...one, text: typeof text === 'string' ? text : formOf(text, one.count as Intl.LDMLPluralRule) }
  }),
})

/** Null when a part of it didn't come. */
export function answered(
  { text }: Wanted,
  at: number,
  texts: Map<string, string>,
  to: Language,
): string | Forms | null {
  if (typeof text === 'string') return texts.get(idOf(at, NO_FORM)) ?? null
  const forms = formsIn(to).flatMap((form) => {
    const found = texts.get(idOf(at, form))
    return found === undefined ? [] : [[form, found] as const]
  })
  return forms.length === formsIn(to).length ? (Object.fromEntries(forms) as Forms) : null
}
