import type { Language } from '@anvaya/shared'
import { describe, expect, it, vi } from 'vitest'
import { filesAt } from '../../web/src/flows/language-files'
import { createLanguage } from '../../web/src/flows/language'
import { createOverheard } from '../../web/src/flows/overheard'
import { wordsFrom } from '../../web/src/flows/words'
import type { LanguageFile } from '../../web/src/flows/words'
import { no, scripted, yes } from '../support/flows'

const en = { go: 'Send' }
const fileOf = (language: Language, to: string): LanguageFile => ({
  language,
  byAi: { checked: null, sentences: { go: { en: 'Send', to } } },
  byPeople: { checked: null, sentences: {} },
})
const FILES: Record<string, LanguageFile> = { 'ta-IN': fileOf('ta-IN', 'அ'), 'hi-IN': fileOf('hi-IN', 'क') }

/** What a phone keeps, for good or only for this tab. */
function memory(first: string | null = null) {
  const kept = { value: first }
  return { kept, get: () => kept.value, set: (value: string | null) => void (kept.value = value) }
}
const profile = (language: Language) => ({
  ...{ id: 'p', name: 'Meera', language, joined: true, city: null, timeZone: 'Asia/Kolkata', pictureId: null },
})

function family(more: { phone?: string[]; kept?: string; tab?: string; loads?: () => Promise<LanguageFile> } = {}) {
  const backend = scripted({ seeProfile: no('sign_in_required'), updateProfile: yes({}) })
  const overheard = createOverheard()
  const shown: { tag: string; direction: string }[] = []
  const [phone, tab] = [memory(more.kept), memory(more.tab)]
  const loaded: string[] = []
  const load = vi.fn((language: Language) => {
    loaded.push(language)
    const file = FILES[language]
    return more.loads ? more.loads() : file ? Promise.resolve(file) : Promise.reject(new Error('none'))
  })
  const flow = createLanguage({
    ...{
      wordsIn: (file: Parameters<typeof wordsFrom>[1]) => wordsFrom(en, file),
      offered: ['hi-IN', 'ta-IN'],
      load,
      call: backend.call,
      overheard,
    },
    ...{ phoneLanguages: () => more.phone ?? ['en-US'], phone, tab },
    show: (tag, direction) => shown.push({ tag, direction }),
  })
  const call = overheard.listenIn(backend.call)
  return { flow, call, backend, loaded, shown, phone: phone.kept, tab: tab.kept, load }
}
const now = ({ flow }: ReturnType<typeof family>) => [flow.now().language, flow.now().words.go]

describe('which language somebody sees first', () => {
  it.each<[string, { phone?: string[]; kept?: string; tab?: string }, string[]]>([
    ['the first of the phone that we have', { phone: ['fr-FR', 'ta', 'hi-IN'] }, ['ta-IN', 'அ']],
    ['English when the phone says English first', { phone: ['en-GB', 'ta-IN'] }, ['en-IN', 'Send']],
    ['English when we have none of them', { phone: ['fr-FR', 'mr-IN'] }, ['en-IN', 'Send']],
    ['what this phone kept, before a guess', { phone: ['ta-IN'], kept: 'hi-IN' }, ['hi-IN', 'क']],
    ['a guess when what it kept is gone', { phone: ['ta-IN'], kept: 'te-IN' }, ['ta-IN', 'அ']],
    ['what was chosen in this tab, before all', { kept: 'hi-IN', tab: 'ta-IN' }, ['ta-IN', 'அ']],
  ])('%s', async (_what, more, expected) => {
    const all = family(more)
    await all.flow.open()
    expect(now(all)).toEqual(expected)
    expect(all.flow.now()).toMatchObject({ isReady: true, trouble: null })
  })

  it('says when to wait, tells the page, and loads only that one', async () => {
    const all = family({ phone: ['ta-IN'] })
    expect(all.flow.now()).toMatchObject({ isReady: false, language: 'en-IN' })
    await Promise.all([all.flow.open(), all.flow.open()])
    expect(all.shown.at(-1)).toEqual({ tag: 'ta-IN', direction: 'ltr' })
    expect(all.loaded).toEqual(['ta-IN'])
    expect(family().flow.now().isReady).toBe(true)
  })

  it('shows English after a while on a slow line, and the language once it came', async () => {
    vi.useFakeTimers()
    let come: (file: LanguageFile) => void = () => undefined
    const all = family({ phone: ['ta-IN'], loads: () => new Promise((resolve) => (come = resolve)) })
    const opening = all.flow.open()
    await vi.advanceTimersByTimeAsync(4000)
    expect(all.flow.now()).toMatchObject({ isReady: true, language: 'en-IN', loading: 'ta-IN' })
    come(fileOf('ta-IN', 'அ'))
    await opening
    vi.useRealTimers()
    expect(all.flow.now()).toMatchObject({ language: 'ta-IN', loading: null })
  })
})

describe('the globe', () => {
  it('offers only what is there, each in its own letters', () => {
    expect(family().flow.now().options).toEqual([
      { language: 'en-IN', tag: 'en-IN', name: 'English' },
      { language: 'ta-IN', tag: 'ta-IN', name: 'தமிழ்' },
      { language: 'hi-IN', tag: 'hi-IN', name: 'हिन्दी' },
    ])
  })

  it('changes everything, keeps it on this phone, and says that AI translated it', async () => {
    const all = family()
    await all.flow.choose('ta-IN')
    expect(now(all)).toEqual(['ta-IN', 'அ'])
    expect([all.phone.value, all.flow.now().isByAi]).toEqual(['ta-IN', true])
    await all.flow.choose('en-IN')
    expect([...now(all), all.flow.now().isByAi]).toEqual(['en-IN', 'Send', false])
    expect(all.backend.asked).toEqual([])
  })

  it('no longer says so once a fluent reader has checked it', async () => {
    const file = fileOf('ta-IN', 'அ')
    const checked = { ...file, byAi: { ...file.byAi, checked: '2026-12-26' } }
    const all = family({ loads: () => Promise.resolve(checked) })
    await all.flow.choose('ta-IN')
    expect(all.flow.now().isByAi).toBe(false)
  })

  it('stays as it was when the line is gone, and works when they try again', async () => {
    const all = family()
    all.load.mockRejectedValueOnce(new Error('offline'))
    await all.flow.choose('ta-IN')
    expect(all.flow.now()).toMatchObject({ language: 'en-IN', trouble: 'not_loaded', loading: null })
    expect([all.phone.value, all.tab.value]).toEqual([null, null])
    await all.flow.choose('ta-IN')
    expect(all.flow.now()).toMatchObject({ language: 'ta-IN', trouble: null })
  })

  it('takes the last of two quick taps', async () => {
    const all = family()
    await Promise.all([all.flow.choose('ta-IN'), all.flow.choose('hi-IN')])
    expect(now(all)).toEqual(['hi-IN', 'क'])
    expect(all.phone.value).toBe('hi-IN')
  })

  it('never offers the long language for tests, but shows it where a test has kept it', async () => {
    const all = family({ kept: 'en-XA' })
    await all.flow.open()
    all.backend.answers.seeProfile = yes(profile('ta-IN'))
    await all.call('seeProfile', {})
    expect(all.flow.now()).toMatchObject({ language: 'en-IN', tag: 'en-XA' })
    expect(all.flow.now().words.go).not.toBe('Send')
    expect(all.flow.now().options.map(({ tag }) => tag)).not.toContain('en-XA')
  })
})

describe('somebody with an account', () => {
  it('sees the language of their profile as soon as they are known, also next time', async () => {
    const all = family()
    all.backend.answers.signIn = yes(profile('ta-IN'))
    await all.call('signIn', { email: 'a@example.com', password: 'long enough' })
    await vi.waitFor(() => {
      expect(now(all)).toEqual(['ta-IN', 'அ'])
    })
    expect(all.phone.value).toBe('ta-IN')
  })

  it('changes their profile with the globe, and nothing else in it', async () => {
    const all = family()
    all.backend.answers.seeProfile = yes(profile('en-IN'))
    await all.call('seeProfile', {})
    await all.flow.choose('ta-IN')
    const { name, city, timeZone, pictureId } = profile('ta-IN')
    expect(all.backend.asked.at(-1)).toEqual({
      name: 'updateProfile',
      input: { name, language: 'ta-IN', city, timeZone, pictureId },
    })
    expect(all.tab.value).toBeNull()
  })

  it('who chose before signing in keeps that, and their profile gets it once', async () => {
    const all = family()
    await all.flow.choose('hi-IN')
    all.backend.answers.seeProfile = yes(profile('en-IN'))
    all.backend.answers.updateProfile = no('internal')
    await all.call('seeProfile', {})
    await vi.waitFor(() => {
      expect(all.flow.now().trouble).toBe('not_saved')
    })
    await all.call('seeProfile', {})
    expect(all.backend.times('updateProfile')).toBe(1)
    expect(now(all)).toEqual(['hi-IN', 'क'])
    all.backend.answers.updateProfile = yes({})
    await all.flow.choose('hi-IN')
    expect(all.flow.now().trouble).toBeNull()
  })

  it('who chose another one while opening the account gets that', async () => {
    const all = family()
    await all.flow.choose('hi-IN')
    all.backend.answers.signUp = yes(profile('ta-IN'))
    await all.call('signUp', { name: 'Meera', email: 'a@example.com', password: 'long enough', language: 'ta-IN' })
    await vi.waitFor(() => {
      expect(now(all)).toEqual(['ta-IN', 'அ'])
    })
    expect(all.backend.times('updateProfile')).toBe(0)
  })

  it('whose language the app does not have yet, keeps it for their stories', async () => {
    const all = family({ phone: ['mr-IN', 'hi-IN'] })
    all.backend.answers.seeProfile = yes(profile('mr-IN'))
    await all.call('seeProfile', {})
    await all.flow.open()
    expect(now(all)).toEqual(['hi-IN', 'क'])
    await all.flow.choose('ta-IN')
    expect(all.backend.times('updateProfile')).toBe(0)
    expect([all.phone.value, all.tab.value]).toEqual(['ta-IN', 'ta-IN'])
  })

  it('sees no old answer flip it back that was asked for before', async () => {
    const all = family()
    all.backend.answers.seeProfile = yes(profile('en-IN'))
    await all.call('seeProfile', {})
    let answer: (value: unknown) => void = () => undefined
    all.backend.answers.seeProfile = new Promise((resolve) => (answer = resolve))
    const late = all.call('seeProfile', {})
    all.backend.answers.seeProfile = yes(profile('en-IN'))
    await all.flow.choose('ta-IN')
    answer(yes(profile('en-IN')))
    await late
    expect(now(all)).toEqual(['ta-IN', 'அ'])
  })

  it('who signs out leaves the phone as it is, and the next one gets their own', async () => {
    const all = family()
    all.backend.answers.seeProfile = yes(profile('mr-IN'))
    await all.call('seeProfile', {})
    await all.flow.choose('ta-IN')
    all.backend.answers.signOut = yes({ done: true })
    await all.call('signOut', {})
    expect([all.tab.value, ...now(all)]).toEqual([null, 'ta-IN', 'அ'])
    all.backend.answers.signIn = yes(profile('hi-IN'))
    await all.call('signIn', { email: 'a@example.com', password: 'long enough' })
    await vi.waitFor(() => {
      expect(now(all)).toEqual(['hi-IN', 'क'])
    })
  })
})

describe('the page behind a private link', () => {
  const opened = async (more: Parameters<typeof family>[0] = {}) => {
    const all = family(more)
    all.backend.answers.seeQuestion = yes({ language: 'ta-IN' })
    await all.call('seeQuestion', {})
    await vi.waitFor(() => {
      expect(all.flow.now().loading).toBeNull()
    })
    return all
  }

  it('is in the language of the link, which changes nothing on the phone of whoever opened it', async () => {
    const all = await opened({ kept: 'hi-IN' })
    expect([...now(all), all.phone.value]).toEqual(['ta-IN', 'அ', 'hi-IN'])
  })

  it('changes with the globe, also when it asks again or is loaded again', async () => {
    const all = await opened()
    await all.flow.choose('hi-IN')
    await all.call('seeQuestion', {})
    expect(now(all)).toEqual(['hi-IN', 'क'])
    expect(all.backend.times('updateProfile')).toBe(0)
    expect(now(await opened({ tab: all.tab.value ?? '' }))).toEqual(['hi-IN', 'क'])
  })
})

describe('the files of a design', () => {
  const ADDRESSES = { './languages/ta-IN.json': '/assets/ta-IN-x1.json', './languages/xx.json': '/assets/xx.json' }
  const files = (response: () => Response) => {
    const asked: string[] = []
    const get = (url: unknown) => {
      asked.push(String(url))
      return Promise.resolve(response())
    }
    return { ...filesAt(ADDRESSES, get), asked }
  }

  it('say which languages there are, and come from where the build put them', async () => {
    const all = files(() => Response.json(FILES['ta-IN']))
    expect(all.offered).toEqual(['ta-IN'])
    expect(await all.load('ta-IN')).toEqual(FILES['ta-IN'])
    expect(all.asked).toEqual(['/assets/ta-IN-x1.json'])
  })

  it.each([
    ['gone', () => new Response('', { status: 404 })],
    ['a page of somebody else', () => new Response('<html>Please pay for Wi-Fi</html>')],
    ['another language', () => Response.json(FILES['hi-IN'])],
  ])('are refused when what comes is %s', async (_what, response) => {
    await expect(files(response).load('ta-IN')).rejects.toThrow()
  })
})
