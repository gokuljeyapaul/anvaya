import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { isForPeopleOnly, wrongWithForms } from '../../scripts/app-words/check'
import { hasOnlyMarks } from '../../scripts/app-words/plan'
import { OWN_NAMES } from '../../web/src/flows/languages'
import type { Copy } from '../../web/src/flows/say'
import { isComplete, sentencesOf } from '../../web/src/flows/words'
import type { LanguageFile, Sentence } from '../../web/src/flows/words'

/** Every design whose words can be in other languages, which its `src/copy/index.ts` says. */
const READY = import.meta.glob('../../web*/src/copy/index.ts', { query: '?raw', import: 'default' })
const ENGLISH = import.meta.glob<Copy>('../../web*/src/copy/en.ts', { eager: true, import: 'en' })
const FOR_LINKS = import.meta.glob<string[] | undefined>('../../web*/src/copy/en.ts', {
  eager: true,
  import: 'forLinks',
})
const FILES = import.meta.glob<unknown>('../../web*/src/copy/languages/*.json', { eager: true, import: 'default' })
const folderOf = (path: string) => path.slice(0, path.indexOf('/src/copy/'))

const designs = Object.keys(READY).map((path) => {
  const folder = folderOf(path)
  const en = ENGLISH[`${folder}/src/copy/en.ts`]
  if (!en) throw new Error(`${folder} has no English words`)
  return { folder, en, sentences: sentencesOf(en) }
})
const formsOf = ({ text }: Sentence) => (typeof text === 'string' ? [text] : Object.values(text))

const Text = z.union([z.string().min(1), z.strictObject({ one: z.string().optional(), other: z.string() })])
const Part = z.strictObject({
  checked: z.iso.date().nullable(),
  by: z.array(z.strictObject({ what: z.enum(['translated', 'read']), by: z.string(), on: z.iso.date() })).optional(),
  sentences: z.record(
    z.string(),
    z.strictObject({ en: Text, to: Text.nullable(), unread: z.literal(true).optional() }),
  ),
})
const File = z.strictObject({ language: z.string(), byAi: Part, byPeople: Part })

describe('the words of each design', () => {
  it('are found', () => {
    expect(designs.map(({ folder }) => folder)).toContain('../../web')
  })

  it.each(designs)('$folder: mark what no machine may translate', ({ sentences }) => {
    const unmarked = sentences.filter((one) => !one.isForPeople && formsOf(one).some(isForPeopleOnly))
    expect(unmarked.map(({ path, text }) => `${path}: ${JSON.stringify(text)}`)).toEqual([])
  })

  it.each(designs)('$folder: keep all about help for people, whatever it says', ({ sentences }) => {
    const help = sentences.filter(({ path }) => path.startsWith('help.'))
    expect(help.length).toBeGreaterThan(5)
    expect(help.filter(({ isForPeople }) => !isForPeople)).toEqual([])
  })

  it.each(designs)('$folder: fill something in only with say()', ({ sentences }) => {
    const wrong = sentences.filter((one) => one.isCall !== formsOf(one).some((text) => /\{\w+\}/u.test(text)))
    expect(wrong.map(({ path }) => path)).toEqual([])
    const odd = sentences.filter((one) => formsOf(one).some((text) => /[{}]/u.test(text.replaceAll(/\{\w+\}/gu, ''))))
    expect(odd.map(({ path }) => path)).toEqual([])
  })
})

describe('what a machine may never translate', () => {
  it.each([
    'Need help?',
    'If something is hard right now, you are not alone with it.',
    'Before your family hears it, an AI checks it for harm.',
    'I agree. Send it',
    'May Anvaya write this down and translate it?',
    'Yes, it may',
    "This stays with you. We weren't sure that it is safe to share.",
    'It is being checked. Others see it as soon as that is done.',
    "We can't check it right now.",
    'What you said about AI before counts here too.',
    'Report this',
    "What your child sees is only what you put on the child's shelf.",
    'Your privacy',
    'Call 112 in an emergency.',
  ])('%s', (text) => {
    expect(isForPeopleOnly(text)).toBe(true)
  })

  it.each([
    'Send',
    'Hello, {name}',
    'Share something',
    'Ask for a story.',
    'Please check your email.',
    'It may work tomorrow.',
  ])('and may: %s', (text) => {
    expect(isForPeopleOnly(text)).toBe(false)
  })
})

const files = Object.entries(FILES).map(([path, file]) => ({ path, file: File.parse(file) }))
/** So that this holds from the first file on. Until then there is none. */
describe('the files of each language', () => {
  it('are of a language we offer, and hold nothing broken or in the wrong place', () => {
    const wrong = files.flatMap(({ path, file: { language, byAi, byPeople } }) => {
      const name = path.slice(path.lastIndexOf('/') + 1)
      if (name !== `${language}.json` || !(language in OWN_NAMES)) return [`${path} is of no language we offer`]
      const sentences = designs.find(({ folder }) => folder === folderOf(path))?.sentences ?? []
      const forPeople = new Set(sentences.filter((one) => one.isForPeople).map((one) => one.path))
      const misplaced = Object.keys(byAi.sentences).filter((at) => forPeople.has(at))
      const broken = [byAi, byPeople].flatMap((part) =>
        Object.entries(part.sentences).flatMap(([at, { en, to }]) =>
          to === null
            ? []
            : [wrongWithForms(en, to, language)].flatMap((why) => (why ? [`${path} ${at}: ${why}`] : [])),
        ),
      )
      return [...misplaced.map((at) => `${path} ${at} is only for people`), ...broken]
    })
    expect(wrong).toEqual([])
  })
})

it('no file has a day beside marks on every sentence, which would leave all of it English', () => {
  expect(files.filter(({ file }) => hasOnlyMarks(file)).map(({ path }) => path)).toEqual([])
})

describe('the page behind a private link', () => {
  it.each(designs)('$folder: is only in languages where people checked all that is agreed to', ({ folder, en }) => {
    const listed = FOR_LINKS[`${folder}/src/copy/en.ts`] ?? []
    const isReady = (language: string) => {
      const file = FILES[`${folder}/src/copy/languages/${language}.json`]
      return file !== undefined && isComplete(en, file as LanguageFile)
    }
    expect(listed.filter((language) => !isReady(language))).toEqual([])
  })
})
