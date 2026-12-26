import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  callAddress,
  Contacts,
  CONTACTS,
  digitByDigit,
  everyHelpline,
  helpFor,
  helplinesFor,
  HOME_COUNTRY,
} from '@anvaya/shared'
import { describe, expect, it } from 'vitest'

const phonesIn = (country: string | null, forChild = false) =>
  helplinesFor(country, forChild).flatMap(({ phones }) => phones)

describe('whom somebody can call', () => {
  it('in India, Tele-MANAS comes first, and then the emergency number', () => {
    expect(HOME_COUNTRY).toBe('IN')
    expect(phonesIn('IN')).toEqual(['14416', '1800-891-4416', '112'])
  })

  it('for a child, Childline comes first, and nobody else is sent there', () => {
    expect(phonesIn('IN', true)).toEqual(['1098', '14416', '1800-891-4416', '112'])
  })

  it('without a country, or in one we know nothing about, there is only the directory', () => {
    expect([phonesIn(null), phonesIn('SG'), phonesIn('toString')]).toEqual([[], [], []])
    expect(CONTACTS.helplineDirectory).toBe('https://findahelpline.com')
  })

  it('two numbers stand in sight, and the rest is folded away with what each is for', () => {
    expect(helpFor('IN', false)).toEqual({
      first: [
        { id: 'tele_manas', name: 'Tele-MANAS', phones: ['14416'] },
        { id: 'emergency', name: null, phones: ['112'] },
      ],
      more: [
        { id: 'tele_manas', name: 'Tele-MANAS', phones: ['1800-891-4416'] },
        { id: 'emergency', name: null, phones: [] },
      ],
    })
    const child = helpFor('IN', true)
    expect(child.first.flatMap(({ phones }) => phones)).toEqual(['1098', '112'])
    expect(child.more.flatMap(({ phones }) => phones)).toEqual(['14416', '1800-891-4416'])
    expect(helpFor(null, false)).toEqual({ first: [], more: [] })
  })

  it('whoever looks for help themselves finds every number', () => {
    expect(everyHelpline('IN').flatMap(({ phones }) => phones)).toEqual(['14416', '1800-891-4416', '1098', '112'])
    expect(everyHelpline(null)).toEqual([])
  })

  it('a tap calls the number, and a screen reader says it digit by digit', () => {
    expect(callAddress('1800-891-4416')).toBe('tel:18008914416')
    expect(digitByDigit('1800-891-4416')).toBe('1 8 0 0, 8 9 1, 4 4 1 6')
  })
})

describe('the data', () => {
  const { IN } = CONTACTS.countries
  const holds = (countries: object) => Contacts.safeParse({ ...CONTACTS, countries }).success

  it('has an emergency number and a source for every country, and says whether a person checked it', () => {
    if (!IN) throw new Error('India is gone')
    const { emergency, helplines } = IN
    expect(holds({ IN })).toBe(true)
    expect(holds({ IN: { helplines } })).toBe(false)
    expect(holds({ IN: { helplines, emergency: { ...emergency, sources: [] } } })).toBe(false)
    expect(holds({ IN: { helplines, emergency: { ...emergency, checked: 'yesterday' } } })).toBe(false)
    expect(holds({ IN: { helplines, emergency: { ...emergency, checked: undefined } } })).toBe(false)
    expect(holds({ IN: { helplines, emergency: { ...emergency, checked: '2026-12-26' } } })).toBe(true)
    expect(holds({ India: { helplines, emergency } })).toBe(false)
  })

  it('says plainly what is missing', () => {
    expect(CONTACTS.abuse).toBeNull()
    expect(CONTACTS.privacy).toBeNull()
  })
})

const DESIGNS = readdirSync('.').filter((name) => name === 'web' || name.startsWith('web-'))
const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) => join(folder, name))

describe('the words', () => {
  const ids = [
    'emergency',
    ...Object.values(CONTACTS.countries).flatMap(({ helplines }) => helplines.map(({ id }) => id)),
  ]
  const languages = DESIGNS.flatMap((design) => {
    const folder = join(design, 'src/copy')
    return readdirSync(folder).flatMap((file) => (/^[a-z]{2,3}\.ts$/.test(file) ? [join(folder, file)] : []))
  })

  it.each(languages)('%s has them for every helpline, or for none', async (file) => {
    interface Help {
      about: Record<string, string>
    }
    const copy = (await import(`../../${file}`)) as Record<string, { help?: Help | { $byPeople: Help } }>
    const marked = Object.values(copy)[0]?.help
    const help = marked && '$byPeople' in marked ? marked.$byPeople : marked
    // Without them, a language shows the English ones. A machine never translates these.
    if (!help) expect(file).not.toMatch(/en\.ts$/)
    else expect(Object.keys(help.about).toSorted()).toEqual(ids.toSorted())
  })
})

describe('no number or address of somebody to turn to is written anywhere else', () => {
  const inData = new Set(
    Object.values(CONTACTS.countries).flatMap(({ emergency, helplines }) =>
      [emergency, ...helplines].flatMap(({ phones }) => phones),
    ),
  )
  const NUMBERS = [...inData].map((phone) => String.raw`(?<![\w.#-])${phone.replaceAll('-', '[- ]?')}(?![\w.%]|-\w)`)
  const LOOKS_LIKE_ONE = [
    ...NUMBERS,
    String.raw`tel:\+?\d`,
    'mailto:',
    String.raw`(?<!\w)\+\d{2}[\d -]{7,}`,
    String.raw`1[89]00[- ]\d{3}`,
    String.raw`[\w.]+@[\w-]+\.(?!test|example)[a-z]{2,}`,
    String.raw`https?://(?!localhost|127\.|www\.w3\.org|[\w.]*example\.)`,
  ]
  const written = (text: string) => text.match(new RegExp(LOOKS_LIKE_ONE.join('|'), 'g')) ?? []

  it('would find one', () => {
    for (const text of ["call: '14416'", 'Dial 112 now', 'tel:100', 'help@anvaya.org', 'https://findahelpline.com'])
      expect(written(text), text).toHaveLength(1)
    expect(written("width: '112px', id: 14416.5, path: 'M-112-252'")).toEqual([])
  })

  it.each(['shared/src', ...DESIGNS])('in %s', (folder) => {
    const files = filesIn(folder).filter(
      (file) => /\.(ts|tsx|json|html)$/.test(file) && !/node_modules|dist|contacts\.json|package/.test(file),
    )
    expect(files.length).toBeGreaterThan(5)
    const found = files.flatMap((file) => written(readFileSync(file, 'utf8')).map((what) => `${file}: ${what}`))
    expect(found).toEqual([])
  })
})

const READS_THEM = /\.(abuse|privacy)\b|\{[^{}]*\b(abuse|privacy)\b[^{}]*\} = CONTACTS\b/

describe('while nobody is named to write to about abuse or privacy', () => {
  it.each(DESIGNS)('%s has no line or button for them', (folder) => {
    // Whoever puts an address in takes this out, and shows it.
    const shown = filesIn(join(folder, 'src')).filter(
      (file) => /\.tsx?$/.test(file) && READS_THEM.test(readFileSync(file, 'utf8')),
    )
    expect(shown).toEqual([])
  })
})
