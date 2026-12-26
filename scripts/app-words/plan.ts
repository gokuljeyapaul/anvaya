import type { Language } from '@anvaya/shared'
import type { AppWords } from '../../api/src/integrations/app-words-port'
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
const saysSomething = ({ text }: Sentence) => textsOf(text).some((one) => /\p{L}/u.test(one) && one !== OUR_NAME)

export const forgotten = (sentences: Sentence[]) =>
  sentences.filter((one) => !one.isForPeople && textsOf(one.text).some(isForPeopleOnly))
const forMachine = (sentences: Sentence[]) =>
  sentences.filter((one) => !one.isForPeople && saysSomething(one) && !textsOf(one.text).some(isForPeopleOnly))

/** What is there already for each sentence, also from another place that says the same. */
function kept(sentences: Sentence[], { byAi }: LanguageFile): [Sentence, Translated | null][] {
  const all = Object.values(byAi.sentences).filter(({ to }) => to !== null)
  return forMachine(sentences).map((one) => {
    const here = byAi.sentences[one.path]
    if (here?.to && isSame(here.en, one.text)) return [one, here]
    return [one, all.find(({ en }) => isSame(en, one.text)) ?? null]
  })
}

export function missingFrom(sentences: Sentence[], file: LanguageFile): Wanted[] {
  const wanted = new Map<string, Wanted>()
  for (const [{ text, path }, there] of kept(sentences, file)) {
    if (there) continue
    const key = JSON.stringify(text)
    const before = wanted.get(key)
    if (before) before.places.push(path)
    else wanted.set(key, { text, places: [path] })
  }
  return [...wanted.values()]
}

/** The file as it should be: what was made is added, and what the app no longer says is gone. */
export function withMade(sentences: Sentence[], file: LanguageFile, made: Translated[]): LanguageFile {
  const byAi = Object.fromEntries(
    kept(sentences, file).flatMap(([{ path, text }, there]): [string, Translated][] => {
      const found = there ?? made.find(({ en }) => isSame(en, text))
      return found ? [[path, { en: text, to: found.to }]] : []
    }),
  )
  const isNew = Object.keys(byAi).some((path) => !(path in file.byAi.sentences)) || made.length > 0
  const empty = sentences
    .filter((one) => one.isForPeople && saysSomething(one))
    .map(({ path, text }): [string, Translated] => [path, { en: text, to: null }])
  return {
    language: file.language,
    byAi: { checked: isNew ? null : file.byAi.checked, sentences: byAi },
    // Whatever people wrote stays, also when the English has changed since. It just isn't shown then.
    byPeople: { ...file.byPeople, sentences: { ...Object.fromEntries(empty), ...file.byPeople.sentences } },
  }
}

export const batchesOf = (wanted: Wanted[]) =>
  Array.from({ length: Math.ceil(wanted.length / SENTENCES_AT_ONCE) }, (_, n) =>
    wanted.slice(n * SENTENCES_AT_ONCE, (n + 1) * SENTENCES_AT_ONCE),
  )

const NO_FORM = 'text'
const idOf = (at: number, form: string) => `${String(at)}.${form}`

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
