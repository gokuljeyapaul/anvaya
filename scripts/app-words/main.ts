import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Language } from '@anvaya/shared'
import { createAppWords, sarvamPrices } from '../../api/src/integrations/sarvam'
import type { Copy } from '../../web/src/flows/say'
import { sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Translated } from '../../web/src/flows/words'
import { CAN_BE_CHECKED, wrongWithForms } from './check'
import { answered, asked, batchesOf, forgotten, missingFrom, textsOf, withMade } from './plan'
import type { Wanted } from './plan'

export interface Needs {
  /** `src/copy` of a design. The files go into `languages/` there. */
  folder: string
  en: Copy
  /** What each part is for and who reads it. */
  about: Record<string, string>
  language: string | undefined
  settings: Partial<Record<string, string>>
  say: (line: string) => void
  /** Null when nobody sits there to answer. */
  ask: ((question: string) => Promise<string>) | null
  send: typeof fetch
  mostPaise?: number
}

/** For one run. The whole app in one language is less. */
const MOST_PAISE = 1500
const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`
const lengthOf = (wanted: Wanted[]) => wanted.flatMap(({ text }) => textsOf(text)).join('').length

/** Has what is missing translated. It costs money, so only a person runs it, and only after a typed yes. */
export async function translateApp(needs: Needs): Promise<number> {
  const { folder, en, about, say } = needs
  const language = CAN_BE_CHECKED.find((one) => one === needs.language) as Language | undefined
  if (!language) {
    say(`Say one of these languages: ${CAN_BE_CHECKED.join(', ')}.`)
    return 1
  }
  const sentences = sentencesOf(en)
  const file = readFile(folder, language)
  for (const { path } of forgotten(sentences)) say(`${path} stays English. Mark it with byPeople().`)
  const wanted = missingFrom(sentences, file)
  if (wanted.length === 0) {
    save(folder, withMade(sentences, file, []))
    say('There is nothing to translate.')
    return 0
  }

  const sarvam = createAppWords({ apiKey: needs.settings.SARVAM_API_KEY ?? '', send: needs.send })
  const all = batchesOf(wanted).map((batch) => ({ batch, words: asked(batch, about, language) }))
  let most = 0
  const now = all.filter(({ words }) => {
    const price = sarvam.mostPaise(words)
    if (most + price > (needs.mostPaise ?? MOST_PAISE)) return false
    most += price
    return true
  })
  showPrice(say, wanted, wanted.length - now.flatMap(({ batch }) => batch).length)
  if (!(await isYes(needs, now.flatMap(({ batch }) => batch).length, most))) return 1
  return (await translateAll()) ? 0 : 1

  /** Stops at the first trouble. Each answer is kept as it comes, so it is never paid for twice. */
  async function translateAll(): Promise<boolean> {
    const made: Translated[] = []
    let paid = 0
    for (const { batch, words } of now) {
      try {
        const { texts, paise } = await sarvam.translate(words)
        paid += paise ?? sarvam.mostPaise(words)
        made.push(...goodOnes(batch, (one, at) => answered(one, at, texts, words.to), words.to, say))
      } catch (error) {
        say(`It didn't work: ${String(error)}. It may have been paid for. What came before it is kept.`)
        return false
      }
      save(folder, withMade(sentences, file, made))
    }
    say(`${String(made.length)} sentences are there, for about ${rupees(paid)}. Have a fluent reader check them.`)
    return true
  }
}

function goodOnes(
  batch: Wanted[],
  answerTo: (one: Wanted, at: number) => Translated['to'],
  language: Language,
  say: Needs['say'],
): Translated[] {
  return batch.flatMap((one, at) => {
    const to = answerTo(one, at)
    const why = to === null ? 'nothing came' : wrongWithForms(one.text, to, language)
    if (why === null) return [{ en: one.text, to }]
    say(`${one.places.join(', ')} stays English: ${why}.`)
    return []
  })
}

function showPrice(say: Needs['say'], wanted: Wanted[], left: number): void {
  for (const { text, places } of wanted) say(`${places.join(', ')}: ${textsOf(text).join(' / ')}`)
  const characters = lengthOf(wanted)
  const other = (characters * sarvamPrices.translatePerThousandCharacters) / 1000
  say(
    `${String(characters)} characters. Sarvam's translation service, without any context, would cost ${rupees(other)}.`,
  )
  if (left > 0) say(`${String(left)} sentences are over the limit for one run, and need another run.`)
}

async function isYes({ settings, say, ask }: Needs, count: number, most: number): Promise<boolean> {
  if (settings.CI || !ask || !settings.SARVAM_API_KEY) {
    say(settings.SARVAM_API_KEY ? 'Only a person runs this, at their own computer.' : 'SARVAM_API_KEY is missing.')
    return false
  }
  const price = `at most ${rupees(most)} by its prices of 26 December 2026`
  const reply = await ask(
    `Sarvam's chat model translates ${String(count)} sentences, ${price}. Type "yes" to pay for it: `,
  )
  if (reply.trim() === 'yes') return true
  say('Nothing was asked, and nothing paid.')
  return false
}

const pathOf = (folder: string, language: string) => join(folder, 'languages', `${language}.json`)

function readFile(folder: string, language: Language): LanguageFile {
  const path = pathOf(folder, language)
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as LanguageFile
  return { language, byAi: { checked: null, sentences: {} }, byPeople: { checked: null, sentences: {} } }
}

function save(folder: string, file: LanguageFile): void {
  mkdirSync(join(folder, 'languages'), { recursive: true })
  writeFileSync(pathOf(folder, file.language), `${JSON.stringify(file, null, 2)}\n`)
}
