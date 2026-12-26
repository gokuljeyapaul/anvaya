import { createAppWords } from '../../api/src/integrations/sarvam'
import type { Copy, Forms } from '../../web/src/flows/say'
import { sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Sentence } from '../../web/src/flows/words'
import { asked, batchesOf, forPeopleToWrite, missingFrom, textsOf, withMade } from './plan'

export interface Design {
  name: string
  en: Copy
  about: Record<string, string>
  /** One for each language it has. */
  files: LanguageFile[]
  /** Whether it is the one that online.json says. */
  isOnline?: boolean
}

/** Only for its price. It has no key, and asks nobody. */
const sarvam = createAppWords({ apiKey: '', send: () => Promise.reject(new Error('This asks nobody')) })
const inEnglish = new Intl.DisplayNames('en', { type: 'language' })
const MOST_SHOWN = 50

/** For a pull request: what a change to the screens leaves to translate and to read. Empty while there is no file. */
export function summaryOf(designs: Design[]): string {
  const sorted = designs.toSorted((a, b) => Number(b.isOnline ?? false) - Number(a.isOnline ?? false))
  const all = sorted.flatMap((design) => design.files.map((file) => deltaOf(design, file, designs)))
  if (all.length === 0) return ''
  return [
    '### The words of the app in other languages',
    '',
    'Only for information. Until a sentence is translated, it is there in English. `npm run translate-app` asks only for what is new.',
    '',
    '| | New or changed, not translated yet | Another design has them, for free | No longer said | It costs at most | For a reader to read | For people to write |',
    '|---|---|---|---|---|---|---|',
    ...all.map(({ row }) => `| ${row.join(' | ')} |`),
    ...all.flatMap(({ lists }) => lists),
    '',
  ].join('\n')
}

function deltaOf({ name, en, about, files, isOnline }: Design, file: LanguageFile, designs: Design[]) {
  const sentences = sentencesOf(en)
  const others = designs.flatMap((one) => (one.files === files ? [] : one.files.filter(isIn(file.language))))
  const wanted = missingFrom(sentences, file, others)
  const free = missingFrom(sentences, file).length - wanted.length
  const said = new Set(sentences.map(({ path }) => path))
  const gone = Object.keys(file.byAi.sentences).filter((path) => !said.has(path)).length
  const paise = batchesOf(wanted).reduce(
    (sum, one) => sum + sarvam.mostPaise.translate(asked(one, about, file.language)),
    0,
  )
  const now = withMade(sentences, file, []).byAi.sentences
  const toRead = sentences.filter(({ path }) => now[path]?.unread)
  const toWrite = forPeopleToWrite(sentences, file)
  const title = `${name}${isOnline ? ' (goes online)' : ''}, ${inEnglish.of(file.language.split('-')[0] ?? '') ?? file.language}`
  const price = `₹${(paise / 100).toFixed(2)}`
  return {
    row: [title, wanted.length, free, gone, price, toRead.length, toWrite.length].map(String),
    lists: [...listed(`${title}: to read`, toRead), ...listed(`${title}: for people to write`, toWrite)],
  }
}

const isIn = (language: string) => (file: LanguageFile) => file.language === language

function listed(title: string, sentences: Sentence[]): string[] {
  if (sentences.length === 0) return []
  const more = sentences.length - MOST_SHOWN
  return [
    ...['', `<details><summary>${title}</summary>`, ''],
    ...sentences.slice(0, MOST_SHOWN).map(({ path, text }) => `- \`${path}\`: ${shown(text)}`),
    ...(more > 0 ? [`- and ${String(more)} more`] : []),
    ...['', '</details>'],
  ]
}

const SIGNS: Record<string, string> = { '|': '&#124;', '<': '&lt;', '>': '&gt;', '&': '&amp;' }
const shown = (text: string | Forms) =>
  textsOf(text)
    .join(' / ')
    .replaceAll(/[|<>&]/gu, (sign) => SIGNS[sign] ?? sign)
