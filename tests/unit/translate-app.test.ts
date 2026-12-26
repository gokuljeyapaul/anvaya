import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { wrongWithSentence } from '../../scripts/app-words/check'
import { translateApp } from '../../scripts/app-words/main'
import type { Needs } from '../../scripts/app-words/main'
import { byPeople, say } from '../../web/src/flows/say'
import type { LanguageFile } from '../../web/src/flows/words'

const EN = {
  name: 'Anvaya',
  go: 'Send',
  again: 'Send',
  none: '',
  join: { title: say('{from} invites you') },
  people: say({ one: 'Only you', other: '{count} people' }),
  help: byPeople({ text: 'You are not alone.' }),
  forgotten: 'An AI checks it for harm.',
}
/** Made up. Only the letters and the places matter. */
const TAMIL: Record<string, string> = {
  Send: 'அனுப்பு',
  '{from} invites you': '{from} அழை',
  'Only you': 'நீ',
  '{count} people': '{count} பேர்',
}

interface Asked {
  messages: { role: string; content: string }[]
  max_tokens: number
}
interface Sentence {
  id: string
  english: string
}
const sentencesIn = ({ messages }: Asked) =>
  (JSON.parse(messages.at(-1)?.content ?? '{}') as { sentences: Sentence[] }).sentences
const answer = (sentences: { id: string; text: string }[]) =>
  Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ sentences }) } }],
    usage: { prompt_tokens: 1000, completion_tokens: 400 },
  })

let folder = ''
let said: string[] = []
let questions: string[] = []
let sent: Asked[] = []
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'copy-'))
  said = []
  questions = []
  sent = []
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})

const run = ({ words = TAMIL, ...more }: Partial<Needs> & { reply?: string; words?: Record<string, string> } = {}) =>
  translateApp({
    by: 'sarvam',
    ...{ folder, en: EN, about: { join: 'Somebody opens an invitation.' }, language: 'ta-IN', today: '2026-12-26' },
    settings: { SARVAM_API_KEY: 'a-made-up-key' },
    say: (line) => said.push(line),
    ask: (question) => {
      questions.push(question)
      return Promise.resolve(more.reply ?? 'yes')
    },
    send: (_url, init) => {
      const asked = JSON.parse(init?.body as string) as Asked
      sent.push(asked)
      return Promise.resolve(
        answer(sentencesIn(asked).map(({ id, english }) => ({ id, text: words[english] ?? english }))),
      )
    },
    ...more,
  })
const path = () => join(folder, 'languages/ta-IN.json')
const made = () => JSON.parse(readFileSync(path(), 'utf8')) as LanguageFile
const translations = () => Object.fromEntries(Object.entries(made().byAi.sentences).map(([at, { to }]) => [at, to]))
const everythingSent = () => sent.flatMap((asked) => sentencesIn(asked).map(({ english }) => english))

describe('having the app translated', () => {
  it('says what it costs at most, both ways, and pays nothing without a yes', async () => {
    for (const reply of ['', 'y', 'no', 'yes please']) expect(await run({ reply })).toBe(1)
    expect(questions[0]).toMatch(/3 sentences.*at most ₹\d+\.\d\d/u)
    // "Send" once, and both forms of the people: 4 + 18 + 8 + 14 characters.
    expect(said.join('\n')).toMatch(/44 characters.*translation service.*₹0\.09/u)
    expect([sent, existsSync(path())]).toEqual([[], false])
  })

  it.each<[string, Partial<Needs>]>([
    ['in CI', { settings: { SARVAM_API_KEY: 'a-made-up-key', CI: 'true' } }],
    ['where nobody can say yes', { ask: null }],
    ['without a key', { settings: {} }],
    ['into English', { language: 'en-IN' }],
    ['into a language written from right to left', { language: 'ur-IN' }],
    ['without a language', { language: undefined }],
  ])('does nothing %s', async (_where, needs) => {
    expect(await run(needs)).toBe(1)
    expect([sent, existsSync(path())]).toEqual([[], false])
  })

  it('asks once for each sentence, and keeps the answers beside the English, unchecked', async () => {
    expect(await run()).toBe(0)
    expect(everythingSent()).toEqual(['Send', '{from} invites you', 'Only you', '{count} people'])
    expect(made().byAi).toEqual({
      checked: null,
      by: [{ what: 'translated', by: 'Sarvam', on: '2026-12-26' }],
      sentences: {
        go: { en: 'Send', to: 'அனுப்பு', unread: true },
        again: { en: 'Send', to: 'அனுப்பு', unread: true },
        'join.title': { en: '{from} invites you', to: '{from} அழை', unread: true },
        people: {
          en: { one: 'Only you', other: '{count} people' },
          to: { one: 'நீ', other: '{count} பேர்' },
          unread: true,
        },
      },
    })
    expect(said.join('\n')).toContain('₹0.02')
    expect(said.join('\n')).not.toContain('a-made-up-key')
  })

  it('tells the model who reads it, how to speak to them, and what to leave alone', async () => {
    await run()
    const [system, user] = sent[0]?.messages.map(({ content }) => content) ?? []
    expect(system).toMatch(/correctly written standard/u)
    for (const word of ['Tamil', 'சொல்லுங்கள்', 'நீங்கள்', 'Anvaya', 'Appa', 'Paati', '{from}'])
      expect(system).toContain(word)
    expect(JSON.parse(user ?? '{}')).toMatchObject({ about: { join: 'Somebody opens an invitation.' } })
    expect(user).toContain('"place":"join.title"')
  })

  it('never sends what only people may translate, and leaves it for them to fill in', async () => {
    await run()
    expect(everythingSent().join(' ')).not.toMatch(/alone|harm/u)
    expect(made().byPeople).toEqual({
      checked: null,
      sentences: { 'help.text': { en: 'You are not alone.', to: null } },
    })
    expect(said.join('\n')).toMatch(/forgotten.*byPeople/u)
  })

  it('pays again only for what changed, and keeps what people corrected', async () => {
    await run()
    const file = made()
    file.byAi.checked = '2026-12-26'
    file.byAi.sentences.again = { en: 'Send', to: 'போ' }
    file.byPeople = { checked: '2026-12-26', sentences: { 'help.text': { en: 'You are not alone.', to: 'நாம்' } } }
    writeFileSync(path(), JSON.stringify(file))
    sent = []
    questions = []
    expect(await run()).toBe(0)
    expect([sent, questions, made().byAi.checked]).toEqual([[], [], '2026-12-26'])
    expect(await run({ en: { ...EN, people: '', stop: 'Stop' }, words: { Stop: 'நில்' } })).toBe(0)
    expect(everythingSent()).toEqual(['Stop'])
    expect(translations()).toEqual({ go: 'அனுப்பு', again: 'போ', 'join.title': '{from} அழை', stop: 'நில்' })
    // The language stays on offer, and only the new sentence waits for a reader.
    expect([made().byAi.checked, made().byPeople]).toEqual(['2026-12-26', file.byPeople])
    const { sentences } = made().byAi
    expect(Object.keys(sentences).filter((at) => sentences[at]?.unread)).toEqual(['go', 'join.title', 'stop'])
  })

  it('leaves a sentence English when its translation is wrong, says why, and asks again next time', async () => {
    const words = { ...TAMIL, '{from} invites you': 'உன்னை அழை', '{count} people': 'people {count}' }
    expect(await run({ words })).toBe(0)
    expect(Object.keys(translations())).toEqual(['go', 'again'])
    expect(said.join('\n')).toMatch(/join\.title.*\{from\}/u)
    sent = []
    await run()
    expect(everythingSent()).toEqual(['{from} invites you', 'Only you', '{count} people'])
  })

  const many = Object.fromEntries(Array.from({ length: 45 }, (_, n) => [`s${String(n)}`, `Send ${String(n)}`]))
  const tamilOf = (english: string) => english.replace('Send', 'அனுப்பு')

  it('stops at the first trouble, and keeps what was paid for', async () => {
    let times = 0
    const send: typeof fetch = (_url, init) => {
      times += 1
      const all = sentencesIn(JSON.parse(init?.body as string) as Asked)
      if (times === 2) return Promise.resolve(new Response('{}', { status: 500 }))
      return Promise.resolve(answer(all.map(({ id, english }) => ({ id, text: tamilOf(english) }))))
    }
    expect(await run({ en: many, send })).toBe(1)
    expect([times, Object.keys(translations()).length]).toEqual([2, 20])
    expect(await run({ en: many, send })).toBe(0)
    expect(Object.keys(translations())).toHaveLength(45)
  })

  it('has a limit for each run, and says what is left', async () => {
    const send: typeof fetch = (_url, init) => {
      const asked = JSON.parse(init?.body as string) as Asked
      sent.push(asked)
      return Promise.resolve(answer(sentencesIn(asked).map(({ id, english }) => ({ id, text: tamilOf(english) }))))
    }
    expect(await run({ en: many, send, mostPaise: 100 })).toBe(0)
    expect(sent).toHaveLength(2)
    expect(questions[0]).toMatch(/40 sentences.*at most ₹0\.\d\d/u)
    expect(said.join('\n')).toMatch(/5 .*another run/u)
  })
})

describe('a translated sentence', () => {
  it.each([
    ['Send it to {name}', '{name} க்கு அனுப்பு'],
    ['Ask Anvaya, {name}.', 'Anvaya, {name}!'.replace('!', ' கேள்.')],
    ['At least 10 characters.', 'குறைந்தது 10 எழுத்துகள்.'],
    ['Written by AI', 'AI எழுதியது'],
  ])('is right: %s', (english, tamil) => {
    expect(wrongWithSentence(english, tamil, 'ta-IN')).toBeNull()
  })

  it.each([
    ['a name that is gone', 'Send it to {name}', 'அனுப்பு'],
    ['a name that was translated', 'Send it to {name}', '{பெயர்} அனுப்பு'],
    ['a name that came twice', 'Send it to {name}', '{name} {name} அனுப்பு'],
    ['no translation at all', 'Send it', 'Send it'],
    ['a half translation', 'Send it now', 'now அனுப்பு'],
    ['the letters of another language', 'Send it', 'भेजो'],
    ['nothing', 'Send it', ' '],
    ['our name in other letters', 'Ask Anvaya', 'அன்வயா கேள்'],
    ['a number that is gone', 'At least 10 characters.', 'குறைந்தது எழுத்துகள்.'],
    ['an explanation with it', 'Send', 'அனுப்பு '.repeat(8)],
    ['a mark of a web page', 'Send', '<b>அனுப்பு</b>'],
    ['an address', 'Send', 'https://அ'],
    ['a sign nobody sees', 'Send', 'அனுப்பு\u202e'],
  ])('is refused with %s', (_what, english, tamil) => {
    expect(wrongWithSentence(english, tamil, 'ta-IN')).toEqual(expect.any(String))
  })
})
