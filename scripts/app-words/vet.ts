import type { Doubt } from '../../api/src/integrations/app-words-port'
import { createAppWords } from '../../api/src/integrations/sarvam'
import { isSame, sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Translated } from '../../web/src/flows/words'
import { languageIn } from './check'
import { isThere, readFile, save } from './files'
import type { Needs } from './main'
import { readNotes, sayDoubts, saveNotes, SARVAM, signed } from './notes'
import type { Notes } from './notes'
import { isYes, MOST_PAISE, rupees, within } from './pay'
import { asked, batchesOf, idsOf, withText } from './plan'

/** With more, its thinking could fill the longest answer, which is then cut off and paid for. */
const AT_ONCE = 22
interface Pair {
  text: Translated['en']
  to: NonNullable<Translated['to']>
  places: string[]
}

/** Sarvam reads what others translated, each pair once. It costs money, and it changes nothing: it only doubts. */
export async function vetApp(needs: Needs & { onlyDoubtful?: boolean }): Promise<number> {
  const { folder, say, about, today } = needs
  const language = languageIn(needs)
  if (!language) return 1
  if (!isThere(folder, language)) {
    say('It has no translation yet.')
    return 1
  }
  let file = readFile(folder, language)
  const notes = readNotes(folder, language)
  const pairs = toRead(needs, file, notes)
  if (pairs.length === 0) {
    say('Sarvam has read all of it.')
    return 0
  }
  const sarvam = createAppWords({ apiKey: needs.settings.SARVAM_API_KEY ?? '', send: needs.send })
  const all = batchesOf(pairs, AT_ONCE).map((batch) => {
    const words = withText(
      asked(batch, about, language),
      batch.map(({ to }) => to),
    )
    return { batch, words, price: sarvam.mostPaise.read(words) }
  })
  const { now, most } = within(all, needs.mostPaise ?? MOST_PAISE)
  const count = now.flatMap(({ batch }) => batch).length
  if (count < pairs.length) say(`${String(pairs.length - count)} are over the limit for one run, and need another run.`)
  if (!(await isYes(needs, `reads ${String(count)} sentences`, most))) return 1

  try {
    say(`Sarvam read ${String(count)} sentences, for about ${rupees(await readAll())}.`)
  } catch (error) {
    say(`It didn't work: ${String(error)}. It may have been paid for. What came before it is kept.`)
    return 1
  }
  sayDoubts(say, notes)
  return 0

  async function readAll(): Promise<number> {
    let paid = 0
    for (const { batch, words, price } of now) {
      const { doubts, paise } = await sarvam.read(words)
      paid += paise ?? price
      batch.forEach((pair, at) => {
        note(
          notes,
          pair,
          [...doubts].filter(([id]) => idsOf(id).at === at).map(([, doubt]) => doubt),
        )
      })
      file = signed(file, 'read', SARVAM, today)
      save(folder, file)
      saveNotes(folder, file, notes)
    }
    return paid
  }
}

function note(notes: Notes, { text, to, places }: Pair, doubts: Doubt[]): void {
  for (const place of places) notes.vetted[place] = { en: text, to }
  // What it finds nothing wrong with is no longer in doubt: then two of three say so.
  const others = Object.entries(notes.doubts).filter(([path]) => !places.includes(path))
  const mine = doubts.length > 0 ? places.map((place) => [place, { to, by: SARVAM, doubts }] as const) : []
  notes.doubts = Object.fromEntries([...others, ...mine])
  notes.changed = Object.fromEntries(Object.entries(notes.changed).filter(([path]) => !places.includes(path)))
}

/** What is translated as the app is now, and Sarvam hasn't read like that. The same pair is read once for all its places. */
function toRead({ en, onlyDoubtful }: Needs & { onlyDoubtful?: boolean }, file: LanguageFile, notes: Notes): Pair[] {
  const pairs = new Map<string, Pair>()
  for (const { path, text } of sentencesOf(en)) {
    const there = file.byAi.sentences[path]
    if (!there?.to || !isSame(there.en, text) || isVetted(notes.vetted[path], there)) continue
    if (onlyDoubtful && !notes.doubts[path] && !notes.changed[path]) continue
    const key = JSON.stringify([text, there.to])
    const pair = pairs.get(key) ?? { text, to: there.to, places: [] }
    pairs.set(key, { ...pair, places: [...pair.places, path] })
  }
  return [...pairs.values()]
}

const isVetted = (vetted: Notes['vetted'][string] | undefined, { en, to }: Translated) =>
  vetted?.to != null && to !== null && isSame(vetted.en, en) && isSame(vetted.to, to)
