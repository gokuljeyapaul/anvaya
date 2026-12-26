import type { AppWordsPort, Doubt } from '../../api/src/integrations/app-words-port'
import { createOllamaAppWords } from '../../api/src/integrations/ollama'
import type { Forms } from '../../web/src/flows/say'
import { isSame } from '../../web/src/flows/words'
import { wrongWithForms } from './check'
import { save } from './files'
import type { Job } from './main'
import { FREE, readNotes, sayDoubts, saveNotes, SECOND, signed } from './notes'
import type { Notes } from './notes'
import { answered, asked, batchesOf, idsOf, withMade, withText } from './plan'
import type { Wanted } from './plan'

/** The free service is shared, so this asks little of it. */
const MOST_REQUESTS = 40
/** The second model thinks long, and with more it needs over two minutes. */
const AT_ONCE = 30
const FIRST_MODEL = 'gemma4:31b'
const SECOND_MODEL = 'deepseek-v4.1-flash'

type Text = string | Forms
interface Pair {
  one: Wanted
  to: Text
}
/** By the id's form, such as "text" or "other". */
type Doubts = Map<string, Doubt>
interface Again {
  one: Wanted
  /** Null when our own check refused it. */
  to: Text | null
  said: Text | null
  doubts: Doubts
}

/** One model writes and another one reads. Where they don't agree, the first looks again, and then a person has to. */
export async function translateFree(job: Job): Promise<boolean> {
  const { say, language, wanted } = job
  const models = modelsFor(job)
  if (!models) return false
  const { first, second } = models
  const work = keeper(job)
  let left = job.mostRequests ?? MOST_REQUESTS
  let waiting = wanted.length
  const again: Again[] = []

  try {
    await askAll()
  } catch (error) {
    say(`It didn't work: ${String(error)}. What came before it is kept.`)
    return false
  }
  if (waiting > 0) say(`${String(waiting)} sentences are over the limit for one run, and need another run.`)
  work.finish()
  return true

  async function askAll(): Promise<void> {
    for (const batch of batchesOf(wanted, AT_ONCE)) {
      // Each batch that has to be looked at again needs two more.
      if (left < 2 + 2 * Math.ceil((again.length + 1) / AT_ONCE)) break
      left -= 2
      again.push(...(await firstTime(batch)))
      waiting -= batch.length
    }
    for (const batch of batchesOf(again, AT_ONCE)) {
      if (left < 2) break
      left -= 2
      await secondTime(batch)
    }
  }

  async function firstTime(batch: Wanted[]): Promise<Again[]> {
    const { good, bad } = await written(first, batch, asked(batch, job.about, language))
    const doubted = await doubtsOf(good)
    work.keep(good, doubted)
    return [...bad, ...doubted.map(({ one, to, doubts }): Again => ({ one, to, said: to, doubts }))]
  }

  async function secondTime(batch: Again[]): Promise<void> {
    const items = batch.map(({ one }) => one)
    const words = asked(items, job.about, language)
    const sentences = words.sentences.map((sentence) => {
      const { at, form } = idsOf(sentence.id)
      const before = beforeOf(batch[at], form)
      return before ? { ...sentence, before } : sentence
    })
    const { good, bad } = await written(first, items, { ...words, sentences })
    for (const { one, doubts } of bad) {
      const before = batch.find((other) => other.one === one)
      if (!before?.to)
        say(`${one.places.join(', ')} stays English: ${[...doubts.values()].map(({ why }) => why).join()}.`)
    }
    const of = ({ one }: Pair) => batch.find((other) => other.one === one)
    const isNew = (pair: Pair) => !hasAgreed(pair.to, of(pair)) && !isKept(pair.to, of(pair))
    const doubted = await doubtsOf(good.filter(isNew))
    const stays = good.flatMap((pair) => {
      const before = of(pair)
      return before && isKept(pair.to, before) ? [{ ...pair, doubts: before.doubts }] : []
    })
    work.keep(good, [...doubted, ...stays])
    work.change(
      good.flatMap((pair) => {
        const before = of(pair)
        return before && !isKept(pair.to, before) ? [{ ...before, to: pair.to }] : []
      }),
    )
  }

  async function written(by: AppWordsPort, batch: Wanted[], words: ReturnType<typeof asked>) {
    const { texts } = await by.translate(words)
    const [good, bad]: [Pair[], Again[]] = [[], []]
    batch.forEach((one, at) => {
      const to = answered(one, at, texts, language)
      const why = to === null ? 'nothing came' : wrongWithForms(one.text, to, language)
      if (to !== null && why === null) good.push({ one, to })
      else
        bad.push({
          one,
          to: null,
          said: to,
          doubts: new Map([['', { kind: 'placeholder', why: why ?? '', better: '' }]]),
        })
    })
    return { good, bad }
  }

  /** The pairs the second model doubts. */
  async function doubtsOf(pairs: Pair[]): Promise<(Pair & { doubts: Doubts })[]> {
    if (pairs.length === 0) return []
    const words = asked(
      pairs.map(({ one }) => one),
      job.about,
      language,
    )
    const { doubts } = await second.read(
      withText(
        words,
        pairs.map(({ to }) => to),
      ),
    )
    return pairs.flatMap((pair, at) => {
      const mine = [...doubts].flatMap(([id, doubt]) => {
        const { at: of, form } = idsOf(id)
        return of === at ? [[form, doubt] as const] : []
      })
      return mine.length > 0 ? [{ ...pair, doubts: new Map(mine) }] : []
    })
  }
}

function modelsFor({ settings, say, send }: Job) {
  const { CI, OLLAMA_API_KEY: apiKey } = settings
  if (CI || !apiKey) {
    say(apiKey ? 'Only a person runs this, at their own computer.' : 'OLLAMA_API_KEY is missing.')
    return null
  }
  const modelIn = (setting: string, usual: string) => [settings[setting], usual].find(Boolean) ?? usual
  return {
    first: createOllamaAppWords({ apiKey, send, model: modelIn('OLLAMA_APP_MODEL', FIRST_MODEL) }),
    second: createOllamaAppWords({ apiKey, send, model: modelIn('OLLAMA_APP_READER', SECOND_MODEL) }),
  }
}

const partOf = (text: Text, form: string): string =>
  typeof text === 'string' ? text : (new Map<string, string>(Object.entries(text)).get(form) ?? text.other)

function beforeOf(again: Again | undefined, form: string) {
  const doubt = again?.doubts.get(form) ?? again?.doubts.get('')
  if (!again || !doubt) return undefined
  return { text: again.said === null ? '' : partOf(again.said, form), why: doubt.why, better: doubt.better }
}

const isKept = (to: Text, before: Again | undefined) => before?.to != null && isSame(to, before.to)

const plain = (text: string) => text.replace(/[\s.!]+$/u, '')
/** Whether it took what the other one proposed, and changed nothing else. */
function hasAgreed(to: Text, before: Again | undefined): boolean {
  if (!before?.to) return false
  const forms = typeof to === 'string' ? ['text'] : Object.keys(to)
  const { to: was, doubts } = before
  return forms.every((form) => plain(partOf(to, form)) === plain(doubts.get(form)?.better ?? partOf(was, form)))
}

/** Writes down each answer as it comes. */
function keeper({ folder, sentences, theirs, language, today, say, ...job }: Job) {
  const made = new Map<Wanted, Text>()
  let doubts: Notes['doubts'] = {}
  const changed: Notes['changed'] = {}
  let file = job.file
  return {
    keep(pairs: Pair[], doubted: (Pair & { doubts: Doubts })[]) {
      for (const { one, to } of pairs) {
        made.set(one, to)
        doubts = Object.fromEntries(Object.entries(doubts).filter(([path]) => !one.places.includes(path)))
      }
      for (const { one, to, doubts: why } of doubted)
        for (const place of one.places) doubts[place] = { to, by: SECOND, doubts: [...why.values()] }
      const all = [...made].map(([{ text }, to]) => ({ en: text, to }))
      file = withMade(sentences, job.file, all, theirs)
      file = signed(signed(file, 'translated', FREE, today), 'read', SECOND, today)
      save(folder, file)
      const before = readNotes(folder, language)
      const others = Object.entries(before.doubts).filter(
        ([path]) => ![...made.keys()].some(({ places }) => places.includes(path)),
      )
      saveNotes(folder, file, { ...before, doubts: { ...Object.fromEntries(others), ...doubts } })
    },
    /** It says yes easily, so a person can see what it changed, and why. */
    change(all: Again[]) {
      for (const { one, to, said: was, doubts: why } of all)
        for (const place of to === null ? [] : one.places)
          changed[place] = { to: to ?? '', was, why: [...why.values()].map((doubt) => doubt.why) }
      const before = readNotes(folder, language)
      saveNotes(folder, file, { ...before, changed: { ...before.changed, ...changed } })
    },
    finish() {
      say(`${String(made.size)} sentences are there, for free. Have a fluent reader check those with "unread".`)
      sayDoubts(say, readNotes(folder, language))
    },
  }
}
