import type { Language } from '@anvaya/shared'
import { createAppWords, sarvamPrices } from '../../api/src/integrations/sarvam'
import type { Copy } from '../../web/src/flows/say'
import { sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Sentence, Translated } from '../../web/src/flows/words'
import { languageIn, wrongWithForms } from './check'
import { isThere, readFile, save } from './files'
import { translateFree } from './free'
import { SARVAM, signed } from './notes'
import { isYes, MOST_PAISE, rupees, within } from './pay'
import type { Payer } from './pay'
import { answered, asked, batchesOf, forgotten, hasOnlyMarks, missingFrom, textsOf, withMade } from './plan'
import type { Wanted } from './plan'

export interface Needs extends Payer {
  /** `src/copy` of a design. The files go into `languages/` and `reading/` there. */
  folder: string
  /** The same of the other designs. What they have is taken from there, and not asked for again. */
  others?: string[]
  en: Copy
  /** What each part is for and who reads it. */
  about: Record<string, string>
  language: string | undefined
  /** The free ones, unless somebody asks for Sarvam. */
  by?: 'free' | 'sarvam'
  today: string
  send: typeof fetch
  mostPaise?: number
  mostRequests?: number
}
/** With what there is to do. */
export interface Job extends Needs {
  language: Language
  sentences: Sentence[]
  file: LanguageFile
  theirs: LanguageFile[]
  wanted: Wanted[]
}

/** Has what is missing translated. Only a person runs it. */
export async function translateApp(needs: Needs): Promise<number> {
  const { folder, others = [], en, say } = needs
  const language = languageIn(needs)
  if (!language) return 1
  const sentences = sentencesOf(en)
  const file = readFile(folder, language)
  if (hasOnlyMarks(file))
    say('`checked` has a day, but all of it stays English: take out "unread" wherever somebody has read a sentence.')
  const theirs = others.filter((one) => isThere(one, language)).map((one) => readFile(one, language))
  for (const { path } of forgotten(sentences)) say(`${path} stays English. Mark it with byPeople().`)
  const wanted = missingFrom(sentences, file, theirs)
  if (wanted.length === 0) {
    save(folder, withMade(sentences, file, [], theirs))
    say('There is nothing to translate.')
    return 0
  }
  const job = { ...needs, language, sentences, file, theirs, wanted }
  return (await (needs.by === 'sarvam' ? translatePaid(job) : translateFree(job))) ? 0 : 1
}

/**
 * Costs money, so it needs a typed yes. Stops at the first trouble. Each answer is kept as it comes, so it is never
 * paid for twice.
 */
async function translatePaid(job: Job): Promise<boolean> {
  const { folder, about, say, language, sentences, file, theirs, wanted } = job
  const sarvam = createAppWords({ apiKey: job.settings.SARVAM_API_KEY ?? '', send: job.send })
  const all = batchesOf(wanted).map((batch) => {
    const words = asked(batch, about, language)
    return { batch, words, price: sarvam.mostPaise.translate(words) }
  })
  const { now, most } = within(all, job.mostPaise ?? MOST_PAISE)
  const count = now.flatMap(({ batch }) => batch).length
  showPrice(say, wanted, wanted.length - count)
  if (!(await isYes(job, `translates ${String(count)} sentences`, most))) return false

  const made: Translated[] = []
  let paid = 0
  for (const { batch, words, price } of now) {
    try {
      const { texts, paise } = await sarvam.translate(words)
      paid += paise ?? price
      made.push(...goodOnes(batch, (one, at) => answered(one, at, texts, language), language, say))
    } catch (error) {
      say(`It didn't work: ${String(error)}. It may have been paid for. What came before it is kept.`)
      return false
    }
    save(folder, signed(withMade(sentences, file, made, theirs), 'translated', SARVAM, job.today))
  }
  say(
    `${String(made.length)} sentences are there, for about ${rupees(paid)}. Have a fluent reader check those with "unread".`,
  )
  return true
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
  const characters = wanted.flatMap(({ text }) => textsOf(text)).join('').length
  const other = (characters * sarvamPrices.translatePerThousandCharacters) / 1000
  say(
    `${String(characters)} characters. Sarvam's translation service, without any context, would cost ${rupees(other)}.`,
  )
  if (left > 0) say(`${String(left)} sentences are over the limit for one run, and need another run.`)
}
