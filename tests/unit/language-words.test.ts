import { describe, expect, expectTypeOf, it } from 'vitest'
import { byPeople, say } from '../../web/src/flows/say'
import { isComplete, sentencesOf, wordsFrom } from '../../web/src/flows/words'
import type { LanguageFile } from '../../web/src/flows/words'

const NEVER = { checked: null, sentences: {} }
const en = {
  go: 'Send',
  join: { title: say('{from} invites you') },
  people: say({ one: 'Only you', other: '{count} people' }),
  steps: ['Open it.', 'Listen.'],
  help: byPeople({ text: 'Help is here.', call: say('Call {name}') }),
  agree: byPeople('I agree'),
}
/** Made up, and no real Hindi: only the forms matter. */
const HINDI: LanguageFile = {
  language: 'hi-IN',
  byAi: {
    checked: null,
    sentences: {
      go: { en: 'Send', to: 'क' },
      'join.title': { en: '{from} invites you', to: 'ख {from}' },
      people: { en: { one: 'Only you', other: '{count} people' }, to: { one: 'ग', other: '{count} घ' } },
      'steps.1': { en: 'Listen.', to: 'ङ' },
    },
  },
  byPeople: { checked: null, sentences: { agree: { en: 'I agree', to: 'च' } } },
}

describe('the words of a design', () => {
  it('are plain sentences, and calls where something is filled in', () => {
    const { words } = wordsFrom(en, null)
    expect([words.go, words.agree, words.help.text]).toEqual(['Send', 'I agree', 'Help is here.'])
    expect(words.join.title({ from: 'Meera' })).toBe('Meera invites you')
    expect(words.steps.map((step) => step)).toEqual(['Open it.', 'Listen.'])
  })

  it('know by their types what has to be filled in', () => {
    const { words } = wordsFrom(en, null)
    expectTypeOf(words.go).toEqualTypeOf<string>()
    expectTypeOf(words.join.title).parameter(0).toHaveProperty('from')
    expectTypeOf(words.people).parameter(0).toHaveProperty('count').toEqualTypeOf<number>()
    // @ts-expect-error A name that isn't in the sentence.
    expect(words.help.call({ who: 'x' })).toBe('Call ')
  })

  it('never take what somebody is called for a place to fill in', () => {
    const { words } = wordsFrom(en, null)
    expect(words.join.title({ from: '{from} $& $1' })).toBe('{from} $& $1 invites you')
  })

  it('say one and many, numbers, lists and days in the way of the language', () => {
    const { words } = wordsFrom(
      {
        ...en,
        many: say({ one: 'One', other: '{count} in all' }),
        to: say('For {names}'),
        day: say('On {day}'),
      },
      null,
    )
    expect([1, 0, 2].map((count) => words.people({ count }))).toEqual(['Only you', '0 people', '2 people'])
    expect(words.many({ count: 123_456 })).toBe('1,23,456 in all')
    expect(words.to({ names: ['Meera', 'Arjun', 'Paati'] })).toBe('For Meera, Arjun and Paati')
    expect(words.day({ day: (tag) => tag })).toBe('On en-IN')
  })
})

describe('a translation', () => {
  it('takes the place of each sentence it has, and English stays for the others and says so', () => {
    const { words, langs } = wordsFrom(en, HINDI)
    expect([words.go, words.join.title({ from: 'Meera' }), ...words.steps]).toEqual(['क', 'ख Meera', 'Open it.', 'ङ'])
    expect([langs.go, langs.join.title, ...langs.steps]).toEqual([undefined, undefined, 'en-IN', undefined])
  })

  it('never says "only one" of none, though Hindi counts 0 as one', () => {
    const { words } = wordsFrom(en, HINDI)
    expect([1, 0, 5].map((count) => words.people({ count }))).toEqual(['ग', '0 घ', '5 घ'])
  })

  it('is not used once the English has changed', () => {
    const { words, langs } = wordsFrom({ ...en, go: 'Send it' }, HINDI)
    expect([words.go, langs.go]).toEqual(['Send it', 'en-IN'])
  })

  it('of what only people may translate shows only once a fluent reader has checked it', () => {
    expect(wordsFrom(en, HINDI).words.agree).toBe('I agree')
    const checked = { ...HINDI, byPeople: { ...HINDI.byPeople, checked: '2026-12-26' } }
    expect(wordsFrom(en, checked).words.agree).toBe('च')
  })

  it("is never a machine's for those, wherever somebody put it", () => {
    const sentences = { agree: { en: 'I agree', to: 'च' }, 'help.text': { en: 'Help is here.', to: 'छ' } }
    const { words, langs } = wordsFrom(en, { ...HINDI, byAi: { checked: '2026-12-26', sentences }, byPeople: NEVER })
    expect([words.agree, words.help.text, langs.help.text]).toEqual(['I agree', 'Help is here.', 'en-IN'])
  })

  it('that a machine added after a person was done is English until somebody has read it', () => {
    const sentences = { go: { en: 'Send', to: 'क' }, 'steps.1': { en: 'Listen.', to: 'ङ', unread: true as const } }
    const said = (checked: string | null) =>
      wordsFrom({ ...en, steps: ['Open it.', 'Listen.'] }, { ...HINDI, byAi: { checked, sentences } })
    const { words, langs } = said('2026-12-26')
    expect([words.go, words.steps[1], langs.go, langs.steps[1]]).toEqual(['क', 'Listen.', undefined, 'en-IN'])
    // Nobody has read any of it yet, so there is nothing to tell apart.
    expect([said(null).words.go, said(null).words.steps[1]]).toEqual(['क', 'ङ'])
  })

  it('that is still missing leaves English', () => {
    const byAi = { checked: null, sentences: { go: { en: 'Send', to: null } } }
    expect(wordsFrom(en, { ...HINDI, byAi }).words.go).toBe('Send')
  })

  it('knows every sentence by its place, and whose it is', () => {
    expect(sentencesOf(en).map(({ path, isForPeople }) => [path, isForPeople])).toEqual([
      ...[['go', false] as const, ['join.title', false] as const, ['people', false] as const],
      ...[['steps.0', false] as const, ['steps.1', false] as const],
      ...[['help.text', true] as const, ['help.call', true] as const, ['agree', true] as const],
    ])
  })
})

describe('what is agreed to', () => {
  const sentences = {
    'help.text': { en: 'Help is here.', to: 'க' },
    'help.call': { en: 'Call {name}', to: '{name} க' },
    agree: { en: 'I agree', to: 'ச' },
  }
  const checked = '2026-12-26'
  const withPeople = (byPeople: LanguageFile['byPeople']) => isComplete(en, { ...HINDI, byPeople })

  it('is complete only when people checked every sentence as it is now', () => {
    expect(withPeople({ checked, sentences })).toBe(true)
    expect(withPeople({ checked: null, sentences })).toBe(false)
    expect(withPeople({ checked, sentences: { ...sentences, agree: { en: 'I agree', to: null } } })).toBe(false)
    expect(withPeople({ checked, sentences: { ...sentences, agree: { en: 'I said yes', to: 'ச' } } })).toBe(false)
    expect(withPeople({ checked, sentences: { ...sentences, agree: { en: 'I agree', to: 'ச', unread: true } } })).toBe(
      false,
    )
  })
})

describe('the language for tests', () => {
  it('is about 40% longer, word by word, and fills in as before', () => {
    const { words, langs } = wordsFrom(en, 'stretched')
    expect(words.agree.length).toBeGreaterThanOrEqual(Math.ceil('I agree'.length * 1.4))
    expect(words.help.text.split(' ')).toHaveLength(3)
    expect(words.join.title({ from: 'Meera' })).toMatch(/^Meera i\S{9,} y\S{4,}$/u)
    expect(words.people({ count: 2 })).toMatch(/^2 p\S{8}$/u)
    expect(langs.go).toBeUndefined()
  })
})
