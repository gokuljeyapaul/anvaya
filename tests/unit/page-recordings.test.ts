import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Language } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { recordPage } from '../../scripts/page-aloud/main'
import type { Needs } from '../../scripts/page-aloud/main'
import { fingerprint, paiseFor, piecesIn, wrongWith } from '../../scripts/page-aloud/plan'
import type { Recordings } from '../../scripts/page-aloud/plan'
import { PAGE_PARTS, PAGE_WORDS } from '../../web/src/flows/page-aloud'
import type { AllPageWords } from '../../web/src/flows/page-aloud'

const REAL = 'web/src/copy/answer-page'
const parts = { open: ['Mm.', 'Hm.'], see: ['Mm.'], talk: ['Aa.'], ask_ai: ['Oo.'], thanks: ['Ee.'] }
const TAMIL = { checked: '2026-12-26', hear: 'La', byAi: 'Lo', parts }
const WORDS: AllPageWords = { 'ta-IN': TAMIL, 'hi-IN': { ...TAMIL, checked: null } }
/** "Mm. Hm.", and four times three letters. */
const CHARACTERS = 7 + 4 * 3

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const soundsIn = (folder: string) => readdirSync(folder).filter((name) => name.endsWith('.mp3'))

describe('what is in the repository', () => {
  it('has every sentence or a plain null, and says whether somebody checked it', () => {
    const Sentences = z.array(z.string().trim().min(1)).min(1).nullable()
    const Words = z.strictObject({
      checked: z.iso.date().nullable(),
      hear: z.string().min(1).nullable(),
      byAi: z.string().min(1).nullable(),
      parts: z.strictObject(Object.fromEntries(PAGE_PARTS.map((part) => [part, Sentences]))),
    })
    expect(z.partialRecord(Language, Words).safeParse(PAGE_WORDS).error).toBeUndefined()
  })

  it('has only recordings of the words as they are now', () => {
    const recordings = readJson(join(REAL, 'recordings.json')) as Recordings
    expect(wrongWith(PAGE_WORDS, recordings, soundsIn(REAL))).toEqual([])
  })

  it('reads the words about the check just as the owner decided them', () => {
    const decided = 'Before your family hears it, an AI checks it for harm.'
    const line = readFileSync('docs/FRONTEND.md', 'utf8')
      .split('\n')
      .find((one) => one.startsWith(`> ${decided}`))
    for (const part of ['open', 'see'] as const) expect(PAGE_WORDS['en-IN']?.parts[part]).toContain(line?.slice(2))
  })

  it('gives a reader every sentence', () => {
    const list = readFileSync(join(REAL, 'TO_CHECK.md'), 'utf8')
    const { hear, byAi, parts: english } = PAGE_WORDS['en-IN'] ?? {}
    const all = [hear, byAi, ...Object.values(english ?? {}).flat()]
    expect(all.length).toBeGreaterThan(8)
    for (const sentence of all) expect(list).toContain(`| ${String(sentence)} `)
  })
})

describe('a recording and its words', () => {
  const good: Recordings = { 'ta-IN': { open: fingerprint('Mm. Hm.') } }
  const files = ['ta-IN.open.mp3']

  it('belong together', () => {
    expect(wrongWith(WORDS, good, files)).toEqual([])
  })

  it.each<[string, AllPageWords, Recordings, string[]]>([
    ['one word changed', { 'ta-IN': { ...TAMIL, parts: { ...parts, open: ['Mm.', 'Ha.'] } } }, good, files],
    ['the check was taken back', { 'ta-IN': { ...TAMIL, checked: null } }, good, files],
    ['the language is gone', {}, good, files],
    ['the file is gone', WORDS, good, []],
    ['a file came from nowhere', WORDS, good, [...files, 'ta-IN.talk.mp3']],
  ])('no longer when %s', (_why, words, recordings, there) => {
    expect(wrongWith(words, recordings, there)).toHaveLength(1)
  })

  it('cost what docs.sarvam.ai says: ₹20 for 10,000 characters', () => {
    expect(paiseFor([{ language: 'ta-IN', part: 'open', text: 'a'.repeat(10_000) }])).toBeCloseTo(2000)
    expect(paiseFor(piecesIn(WORDS, 'ta-IN'))).toBeCloseTo(CHARACTERS * 0.2)
  })
})

describe('the command that makes the recordings', () => {
  let folder = ''
  let said: string[] = []
  let asked: string[] = []
  let sent: { text: string; language_code: string }[] = []
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'page-'))
    writeFileSync(join(folder, 'words.json'), JSON.stringify(WORDS))
    writeFileSync(join(folder, 'recordings.json'), '{}')
    said = []
    asked = []
    sent = []
  })
  afterEach(() => {
    rmSync(folder, { recursive: true })
  })

  const run = (more: Partial<Needs> & { reply?: string } = {}) =>
    recordPage({
      folder,
      settings: { SARVAM_API_KEY: 'a-made-up-key' },
      say: (line) => said.push(line),
      ask: (question) => {
        asked.push(question)
        return Promise.resolve(more.reply ?? 'yes')
      },
      send: (_url, init) => {
        sent.push(JSON.parse(init?.body as string) as (typeof sent)[number])
        return Promise.resolve(Response.json({ audios: [btoa('ID3 a made-up sound')] }))
      },
      ...more,
    })
  const recorded = () => readJson(join(folder, 'recordings.json'))

  it('says the characters and the exact price first, and asks nothing without a yes', async () => {
    for (const reply of ['', 'y', 'no', 'yes please']) expect(await run({ reply })).toBe(1)
    expect(asked[0]).toContain(`${String(CHARACTERS)} characters`)
    expect(asked[0]).toContain('₹0.038')
    expect([sent, soundsIn(folder), recorded()]).toEqual([[], [], {}])
  })

  it.each<[string, Partial<Needs>]>([
    ['in CI', { settings: { SARVAM_API_KEY: 'a-made-up-key', CI: 'true' } }],
    ['where nobody can say yes', { ask: null }],
    ['without a key', { settings: {} }],
  ])('does nothing %s', async (_where, needs) => {
    expect(await run(needs)).toBe(1)
    expect([sent, soundsIn(folder)]).toEqual([[], []])
  })

  it('records only what a reader checked, and what belongs together', async () => {
    expect(await run()).toBe(0)
    expect(new Set(sent.map(({ language_code: language }) => language))).toEqual(new Set(['ta-IN']))
    expect(sent.map(({ text }) => text)).toEqual(['Mm. Hm.', 'Mm.', 'Aa.', 'Oo.', 'Ee.'])
    expect(said.join('\n')).toMatch(/hi-IN.*nobody has checked/iu)
    expect(wrongWith(WORDS, recorded() as Recordings, soundsIn(folder))).toEqual([])
  })

  it('pays again only for what changed', async () => {
    await run()
    writeFileSync(
      join(folder, 'words.json'),
      JSON.stringify({ 'ta-IN': { ...TAMIL, parts: { ...parts, talk: ['Uu!'] } } }),
    )
    sent = []
    expect(await run()).toBe(0)
    expect(sent.map(({ text }) => text)).toEqual(['Uu!'])
    asked = []
    expect(await run()).toBe(0)
    expect(asked).toEqual([])
  })

  it('stops at the first trouble, and keeps what was paid for', async () => {
    let times = 0
    const send = () => {
      times += 1
      return Promise.resolve(
        times === 1 ? Response.json({ audios: [btoa('ID3 a made-up sound')] }) : new Response('{}', { status: 500 }),
      )
    }
    expect(await run({ send })).toBe(1)
    expect(times).toBe(2)
    expect(soundsIn(folder)).toEqual(['ta-IN.open.mp3'])
    expect(wrongWith(WORDS, recorded() as Recordings, soundsIn(folder))).toEqual([])
    expect(said.join('\n')).not.toContain('a-made-up-key')
  })
})
