import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Needs } from '../../scripts/app-words/main'
import { translateApp } from '../../scripts/app-words/main'
import type { Notes } from '../../scripts/app-words/notes'
import { vetApp } from '../../scripts/app-words/vet'
import { say } from '../../web/src/flows/say'
import type { LanguageFile } from '../../web/src/flows/words'
import { standIn } from '../support/app-words-stand-in'
import type { AskedSentence } from '../support/app-words-stand-in'

const [FIRST, SECOND] = ['first-model', 'second-model']
const EN = { go: 'Send it', stop: 'Stop it', join: { title: say('{from} invites you') } }
const SEND = 'அனுப்பு'
const STOP = 'நிறுத்து'
const TAMIL: Record<string, string> = { 'Send it': SEND, 'Stop it': STOP, '{from} invites you': '{from} அழை' }
const doubt = (better: string) => ({ kind: 'grammar', why: 'The ending is wrong', better })

let folder = ''
let said: string[] = []
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'copy-'))
  said = []
})
afterEach(() => {
  rmSync(folder, { recursive: true })
})
const read = (path: string) => JSON.parse(readFileSync(join(folder, path), 'utf8')) as unknown
const made = () => read('languages/ta-IN.json') as LanguageFile
const notes = () => read('reading/ta-IN.json') as Notes
const settings = { OLLAMA_API_KEY: 'made-up', OLLAMA_APP_MODEL: FIRST, OLLAMA_APP_READER: SECOND }
const needs = (send: typeof fetch, more: Partial<Needs> = {}): Needs => ({
  ...{ folder, en: EN, about: { join: 'An invitation.' }, language: 'ta-IN', today: '2026-12-26', settings, send },
  say: (line) => said.push(line),
  ask: () => Promise.reject(new Error('It is free, so nobody has to say yes')),
  ...more,
})

interface Two {
  first?: (one: AskedSentence) => string | undefined
  second?: (one: AskedSentence) => object | null
}
const both = ({ first = () => undefined, second = () => null }: Two = {}) =>
  standIn((one, { model }) =>
    model === SECOND ? second(one) : { text: first(one) ?? TAMIL[one.english] ?? one.english },
  )

describe('having the app translated for free', () => {
  it('has one model write and another one read, and says who did what', async () => {
    const { sent, send } = both()
    expect(await translateApp(needs(send))).toBe(0)
    expect(sent.map(({ model }) => model)).toEqual([FIRST, SECOND])
    expect(sent.every(({ url }) => url.startsWith('https://ollama.com/'))).toBe(true)
    expect(sent[1]?.sentences.map(({ text }) => text)).toEqual([SEND, STOP, '{from} அழை'])
    expect(made().byAi.checked).toBeNull()
    expect(made().byAi.by).toEqual([
      { what: 'translated', by: 'a free AI', on: '2026-12-26' },
      { what: 'read', by: 'another free AI', on: '2026-12-26' },
    ])
    expect(JSON.stringify([made(), notes()])).not.toMatch(/first-model|second-model|gemma/u)
    expect(notes().doubts).toEqual({})
  })

  it('lets the first look again with the reason, and is content when both agree', async () => {
    const { sent, send } = both({
      first: ({ english, before }) => (english === 'Send it' ? (before?.better ?? 'அனுப்ப') : undefined),
      second: ({ text }) => (text === 'அனுப்ப' ? doubt(SEND) : null),
    })
    await translateApp(needs(send))
    expect(sent.map(({ model }) => model)).toEqual([FIRST, SECOND, FIRST])
    expect(sent[2]?.sentences).toMatchObject([{ before: { text: 'அனுப்ப', why: 'The ending is wrong', better: SEND } }])
    expect([made().byAi.sentences.go?.to, notes().doubts]).toEqual([SEND, {}])
    // It nods too easily, so a person can see what it changed and why.
    expect(notes().changed).toEqual({ go: { to: SEND, was: 'அனுப்ப', why: ['The ending is wrong'] } })
  })

  it('keeps what they do not agree on for a person, with both and the reason', async () => {
    const { sent, send } = both({ second: ({ text }) => (text === SEND ? doubt('அனுப்புங்கள்') : null) })
    await translateApp(needs(send))
    expect(sent).toHaveLength(3)
    expect(made().byAi.sentences.go).toEqual({ en: 'Send it', to: SEND, unread: true })
    expect(notes().doubts).toEqual({
      go: { to: SEND, by: 'another free AI', doubts: [doubt('அனுப்புங்கள்')] },
    })
    expect(said.join('\n')).toMatch(/1 .*doubt[^]*go: அனுப்பு[^]*அனுப்புங்கள்/u)
  })

  it('counts no doubt that proposes what is there already', async () => {
    const { sent, send } = both({ second: ({ text = '' }) => doubt(` ${text}`) })
    await translateApp(needs(send))
    expect([sent.length, notes().doubts]).toEqual([2, {}])
  })

  it('has a third wording read once more', async () => {
    const third = 'அனுப்பலாம்'
    const { sent, send } = both({
      first: ({ english, before }) => (english === 'Send it' && before ? third : undefined),
      second: ({ text }) => (text === SEND ? doubt('அனுப்புங்கள்') : null),
    })
    await translateApp(needs(send))
    expect(sent.map(({ model }) => model)).toEqual([FIRST, SECOND, FIRST, SECOND])
    expect(sent[3]?.sentences.map(({ text }) => text)).toEqual([third])
    expect([made().byAi.sentences.go?.to, notes().doubts]).toEqual([third, {}])
  })

  it('says what the check found, and leaves a sentence English when it is wrong again', async () => {
    const { sent, send } = both({ first: ({ english }) => (english === 'Stop it' ? 'Stop' : undefined) })
    await translateApp(needs(send))
    expect(sent[2]?.sentences[0]?.before?.why).toMatch(/not a letter/u)
    expect(Object.keys(made().byAi.sentences)).toEqual(['go', 'join.title'])
    expect(said.join('\n')).toMatch(/stop stays English/u)
  })

  it.each<[string, Partial<Needs>]>([
    ['in CI', { settings: { ...settings, CI: 'true' } }],
    ['without a key', { settings: {} }],
  ])('does nothing %s', async (_where, more) => {
    const { sent, send } = both()
    expect(await translateApp(needs(send, more))).toBe(1)
    expect([sent, existsSync(join(folder, 'languages'))]).toEqual([[], false])
  })

  it('asks only for what is new, and works where nobody sits', async () => {
    await translateApp(needs(both().send))
    const { sent, send } = both({ first: () => 'வா' })
    await translateApp(needs(send, { en: { ...EN, come: 'Come here' }, ask: null }))
    expect(sent.map(({ sentences }) => sentences.map(({ english }) => english))).toEqual([['Come here'], ['Come here']])
  })

  it('has a limit of requests, stops at the first trouble, and keeps what it has', async () => {
    const en = Object.fromEntries(Array.from({ length: 90 }, (_, n) => [`s${String(n)}`, `Send ${String(n)}`]))
    const { sent, send } = both({ first: ({ english }) => english.replace('Send', SEND) })
    expect(await translateApp(needs(send, { en, mostRequests: 6 }))).toBe(0)
    expect([sent.length, Object.keys(made().byAi.sentences).length]).toEqual([4, 60])
    expect(said.join('\n')).toMatch(/30 .*another run/u)
    const broken = () => Promise.resolve(new Response('{}', { status: 500 }))
    expect(await translateApp(needs(broken, { en }))).toBe(1)
    expect(Object.keys(made().byAi.sentences)).toHaveLength(60)
  })
})

describe('Sarvam as the last reader', () => {
  const yes = { settings: { SARVAM_API_KEY: 'made-up' }, ask: () => Promise.resolve('yes') }
  beforeEach(async () => {
    const { send } = both({ second: ({ text }) => (text === SEND ? doubt('அனுப்புங்கள்') : null) })
    await translateApp(needs(send))
  })

  it('says what it costs at most, and does nothing without a yes, or in CI', async () => {
    const { sent, send } = standIn(() => null)
    let question = ''
    const ask = (one: string) => {
      question = one
      return Promise.resolve('no')
    }
    expect(await vetApp(needs(send, { ...yes, ask }))).toBe(1)
    expect(question).toMatch(/3 sentences.*at most ₹\d/u)
    expect(await vetApp(needs(send, { ...yes, settings: { ...yes.settings, CI: 'true' } }))).toBe(1)
    expect(await vetApp(needs(send, { ...yes, ask: null }))).toBe(1)
    expect(sent).toEqual([])
  })

  it('reads each pair once, and never changes it', async () => {
    const { sent, send } = standIn(({ english }) => (english === 'Stop it' ? doubt('நிறுத்துங்கள்') : null))
    const before = made().byAi.sentences
    expect(await vetApp(needs(send, yes))).toBe(0)
    expect(sent[0]?.url).toContain('api.sarvam.ai')
    expect(sent[0]?.sentences).toHaveLength(3)
    expect(made().byAi.sentences).toEqual(before)
    expect(made().byAi.by).toContainEqual({ what: 'read', by: 'Sarvam', on: '2026-12-26' })
    // Two of three said "Send it" is right, so that doubt is gone.
    expect(notes().doubts).toEqual({ stop: { to: STOP, by: 'Sarvam', doubts: [doubt('நிறுத்துங்கள்')] } })
    expect(await vetApp(needs(send, yes))).toBe(0)
    expect(sent).toHaveLength(1)
    const file = made()
    file.byAi.sentences.go = { en: 'Send it', to: 'அனுப்புங்கள்' }
    writeFileSync(join(folder, 'languages/ta-IN.json'), JSON.stringify(file))
    await vetApp(needs(send, yes))
    expect(sent[1]?.sentences.map(({ english }) => english)).toEqual(['Send it'])
  })

  it('asks about few at once and waits long, because an answer that is cut off is paid for too', async () => {
    const en = Object.fromEntries(Array.from({ length: 45 }, (_, n) => [`s${String(n)}`, `Send ${String(n)}`]))
    const { send: free } = both({ first: ({ english }) => english.replace('Send', SEND) })
    await translateApp(needs(free, { en }))
    const { sent, send } = standIn(() => null)
    const waits = vi.spyOn(AbortSignal, 'timeout')
    await vetApp(needs(send, { ...yes, en }))
    expect(sent.map(({ sentences }) => sentences.length)).toEqual([22, 22, 1])
    expect(waits.mock.calls).toEqual([[300_000], [300_000], [300_000]])
    waits.mockRestore()
  })

  it('reads only the doubtful ones when asked to', async () => {
    const { sent, send } = standIn(() => null)
    await vetApp({ ...needs(send, yes), onlyDoubtful: true })
    expect(sent.map(({ sentences }) => sentences.map(({ english }) => english))).toEqual([['Send it']])
    expect(notes().doubts).toEqual({})
  })

  it('counts what was changed after a doubt as doubtful, until it has read it', async () => {
    rmSync(join(folder, 'languages'), { recursive: true })
    const first = ({ before }: AskedSentence) => before?.better
    const { send } = both({ first, second: ({ text }) => (text === STOP ? doubt('நிறுத்துங்கள்') : null) })
    await translateApp(needs(send))
    const sarvam = standIn(() => null)
    await vetApp({ ...needs(sarvam.send, yes), onlyDoubtful: true })
    expect(sarvam.sent[0]?.sentences.map(({ text }) => text)).toEqual(['நிறுத்துங்கள்'])
    expect(notes().changed).toEqual({})
  })
})
