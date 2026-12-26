import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { summaryOf } from '../../scripts/app-words/delta'
import type { Design } from '../../scripts/app-words/delta'
import { languagesOf } from '../../scripts/app-words/designs.js'
import { translateApp } from '../../scripts/app-words/main'
import { hasOnlyMarks, missingFrom, withMade } from '../../scripts/app-words/plan'
import { byPeople, say } from '../../web/src/flows/say'
import type { Copy } from '../../web/src/flows/say'
import { sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Translated } from '../../web/src/flows/words'
import { inside, readWorkflow, stepsOf, words } from '../support/workflow'

const NOTHING = { checked: null, sentences: {} }
const DAY = '2026-12-26'
const file = (sentences: Record<string, Translated>, checked: string | null = null): LanguageFile => ({
  ...{ language: 'ta-IN', byAi: { checked, sentences }, byPeople: NOTHING },
})
const unread = (en: string, to: string): Translated => ({ en, to, unread: true })
const read = (en: string, to: string): Translated => ({ en, to })

const wantedIn = (en: Copy, own: LanguageFile, ...others: LanguageFile[]) =>
  missingFrom(sentencesOf(en), own, others).map(({ text }) => text)
const madeOf = (en: Copy, own: LanguageFile, ...others: LanguageFile[]) =>
  withMade(sentencesOf(en), own, [], others).byAi

describe('a sentence that another design has already', () => {
  const invites = say('{from} invites you')

  it('is taken from there, and never paid for again', () => {
    const other = file({ 'letters.title': unread('{from} invites you', '{from} அழை') })
    expect(wantedIn({ join: invites }, file({}), other)).toEqual([])
    expect(madeOf({ join: invites }, file({}), other).sentences).toEqual({
      join: unread('{from} invites you', '{from} அழை'),
    })
  })

  it.each([
    ['Open', 'one word'],
    ['Hello, {name}', 'one word and a name'],
  ])('is asked anew for %s, unless it stands in the same place (%s)', (text) => {
    const en = { gate: { open: text.includes('{') ? say(text) : text } }
    const elsewhere = file({ 'shop.open': read(text, 'அ {name}') }, DAY)
    const same = file({ 'gate.open': read(text, 'ஆ {name}') }, DAY)
    expect(wantedIn(en, file({}), elsewhere)).toEqual([text])
    expect(wantedIn(en, file({}), elsewhere, same)).toEqual([])
    expect(madeOf(en, file({}), elsewhere, same).sentences['gate.open']?.to).toBe('ஆ {name}')
  })

  it('comes from where a person read it, before where only AI wrote it', () => {
    const [byAi, byPerson] = [file({ a: unread('Send it now', 'அ') }), file({ b: read('Send it now', 'ஆ') }, DAY)]
    for (const others of [
      [byAi, byPerson],
      [byPerson, byAi],
    ])
      expect(madeOf({ a: 'Send it now' }, file({}), ...others).sentences.a?.to).toBe('ஆ')
  })

  it('never replaces what this design has, because a person may have corrected it', () => {
    const other = file({ a: read('Send it now', 'ஆ') }, DAY)
    expect(madeOf({ a: 'Send it now' }, file({ a: unread('Send it now', 'அ') }), other).sentences.a?.to).toBe('அ')
  })

  it('is new when its English is another one now', () => {
    expect(wantedIn({ a: 'Send it later' }, file({}), file({ a: read('Send it now', 'ஆ') }, DAY))).toEqual([
      'Send it later',
    ])
  })
})

it('asks for no translation of a name by itself', () => {
  expect(wantedIn({ hello: say('{name},'), rest: say('{name} is here') }, file({}))).toEqual(['{name} is here'])
})

describe('what a reader has to read', () => {
  const en = { go: 'Send it now', stop: 'Stop it now' }

  it('is only what came since they were done, and their day stays', () => {
    const before = file({ go: read('Send it now', 'அ') }, DAY)
    const { byAi } = withMade(sentencesOf(en), before, [{ en: 'Stop it now', to: 'ஆ' }])
    expect(byAi).toEqual({
      checked: DAY,
      sentences: { go: read('Send it now', 'அ'), stop: unread('Stop it now', 'ஆ') },
    })
  })

  it('stays so until somebody takes the mark away', () => {
    const before = file({ go: read('Send it now', 'அ'), stop: unread('Stop it now', 'ஆ') }, DAY)
    expect(madeOf(en, before)).toEqual(before.byAi)
  })

  it('is everything when a day stands beside marks on every sentence, and that is said', async () => {
    const early = file({ go: unread('Send it now', 'அ') }, DAY)
    expect([early, file({}, DAY), file({ go: unread('Send it now', 'அ') })].map(hasOnlyMarks)).toEqual([
      true,
      false,
      false,
    ])
    const folder = mkdtempSync(join(tmpdir(), 'copy-'))
    mkdirSync(join(folder, 'languages'))
    writeFileSync(join(folder, 'languages/ta-IN.json'), JSON.stringify(early))
    const said: string[] = []
    const never = () => Promise.reject(new Error('Nobody may be asked'))
    const needs = { folder, about: {}, today: DAY, language: 'ta-IN', settings: {}, ask: never, send: never }
    await translateApp({ ...needs, en: { go: 'Send it now' }, say: (line) => said.push(line) })
    rmSync(folder, { recursive: true })
    expect(said.join('\n')).toMatch(/all of it stays English.*"unread"/iu)
  })

  it('is not what somebody read in the same place of another design', () => {
    const [own, other] = [file({ go: read('Send it now', 'அ') }, DAY), file({ stop: read('Stop it now', 'ஆ') }, DAY)]
    expect(madeOf(en, own, other)).toEqual({
      checked: DAY,
      sentences: { ...own.byAi.sentences, stop: read('Stop it now', 'ஆ') },
    })
  })
})

describe('with files on a disk', () => {
  let root = ''
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'designs-'))
  })
  afterEach(() => {
    rmSync(root, { recursive: true })
  })

  it('takes everything it can before it speaks of money', async () => {
    const [web, grey] = [join(root, 'web'), join(root, 'web-grey')]
    mkdirSync(join(web, 'languages'), { recursive: true })
    writeFileSync(join(web, 'languages/ta-IN.json'), JSON.stringify(file({ go: unread('Send it now', 'அ') })))
    const said: string[] = []
    const never = () => Promise.reject(new Error('Nobody may be asked'))
    const needs = {
      about: {},
      today: DAY,
      language: 'ta-IN',
      settings: { SARVAM_API_KEY: 'made-up' },
      ask: never,
      send: never,
    }
    const line = (one: string) => void said.push(one)
    expect(await translateApp({ ...needs, folder: grey, others: [web], en: { go: 'Send it now' }, say: line })).toBe(0)
    const made = JSON.parse(readFileSync(join(grey, 'languages/ta-IN.json'), 'utf8')) as LanguageFile
    expect(made.byAi.sentences).toEqual({ go: unread('Send it now', 'அ') })
  })
})

describe('what a pull request says about the words', () => {
  const en = {
    go: 'Send it now',
    stop: 'Stop | it <now>',
    more: 'Show more of it',
    shared: 'Said in both designs',
    agree: byPeople('I agree. Send it'),
  }
  const own = file({ go: read('Send it now', 'அ'), stop: unread('Stop | it <now>', 'ஆ'), old: read('Gone', 'இ') })
  const other = file({ shared: read('Said in both designs', 'ஈ') }, DAY)
  const designs = [
    { name: 'web', en, about: {}, files: [own] },
    { name: 'web-grey', en: { shared: 'Said in both designs' }, about: {}, files: [other] },
  ]

  it('is how much is new, how much went, what it costs at most, and what to read', () => {
    const text = summaryOf(designs)
    expect(text).toMatch(/web, Tamil.*\| 1 \| 1 \| 1 \| ₹\d+\.\d\d \| 1 \| 1 \|/u)
    expect(text).toMatch(/web-grey, Tamil.*\| 0 \| 0 \| 0 \| ₹0\.00 \| 0 \| 0 \|/u)
    expect(text).toContain('`stop`')
    expect(text).toContain('`agree`')
    expect(text).toContain('Stop &#124; it &lt;now&gt;')
    expect(text).not.toContain('`go`')
  })

  it('begins with the design that goes online, and says that it does', () => {
    const [web, grey] = designs
    const rows = summaryOf(
      [{ name: 'web-lamp', en, about: {}, files: [other], isOnline: true }, web, grey].toReversed() as Design[],
    )
      .split('\n')
      .filter((line) => line.startsWith('| web'))
    expect(rows.map((row) => row.split(' | ')[0])).toEqual([
      '| web-lamp (goes online), Tamil',
      '| web-grey, Tamil',
      '| web, Tamil',
    ])
  })

  it('counts a design with the languages of the one it is made of, while it has none of its own', () => {
    expect(languagesOf('web-lamp', (folder) => folder !== 'web-lamp')).toBe('web-grey')
    expect(languagesOf('web-lamp', () => true)).toBe('web-lamp')
    expect(languagesOf('web', () => false)).toBe('web')
  })

  it('is nothing while no design has another language', () => {
    expect(summaryOf([{ name: 'web', en, about: {}, files: [] }])).toBe('')
  })

  it('never turns a check red, and has no key', async () => {
    const checks = inside(inside((await readWorkflow('pull-request.yml')).jobs).checks)
    const step = stepsOf(checks).find(({ run }) => words(run).includes('untranslated'))
    expect(step).toMatchObject({ 'continue-on-error': 'true' })
    expect([step?.env, checks.env]).toEqual([undefined, undefined])
  })
})
