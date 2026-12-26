import type { Language } from '@anvaya/shared'
import { describe, expect, it, vi } from 'vitest'
import { filesAt } from '../../web/src/flows/language-files'
import { yes } from '../support/flows'
import { family, FILES, now, profile } from '../support/language'
import type { Given } from '../support/language'

describe('the page behind a private link', () => {
  const opened = async (more: Given = {}) => {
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

describe('a language in which nobody checked what is agreed to', () => {
  const link = (language: Language) => yes({ language })
  const tags = ({ flow }: ReturnType<typeof family>) => flow.now().options.map(({ language }) => language)

  it('is there inside the app, and neither shown nor offered behind a private link', async () => {
    const all = family({ kept: 'ta-IN', forLinks: ['hi-IN'] })
    await all.flow.open()
    expect(now(all)).toEqual(['ta-IN', 'அ'])
    let answer: (value: unknown) => void = () => undefined
    all.backend.answers.seeQuestion = new Promise((resolve) => (answer = resolve))
    const seen = all.call('seeQuestion', {})
    await vi.waitFor(() => {
      expect(now(all)).toEqual(['en-IN', 'Send'])
    })
    answer(link('ta-IN'))
    await seen
    await all.flow.choose('ta-IN')
    expect(now(all)).toEqual(['en-IN', 'Send'])
    expect(tags(all)).toEqual(['en-IN', 'hi-IN'])
    await all.flow.choose('hi-IN')
    await all.call('seeQuestion', {})
    expect(now(all)).toEqual(['hi-IN', 'क'])
  })

  it('stays away from that page also when it is listed by mistake', async () => {
    const all = family({ isComplete: () => false })
    all.backend.answers.seeQuestion = link('ta-IN')
    await all.call('seeQuestion', {})
    await vi.waitFor(() => {
      expect([tags(all), all.flow.now().loading]).toEqual([['en-IN', 'hi-IN'], null])
    })
    await all.call('seeQuestion', {})
    expect(now(all)).toEqual(['en-IN', 'Send'])
    expect(all.loaded).toEqual(['ta-IN'])
  })

  it('does not come in by a late answer about who is signed in', async () => {
    const all = family({ forLinks: [] })
    let answer: (value: unknown) => void = () => undefined
    all.backend.answers.seeProfile = new Promise((resolve) => (answer = resolve))
    const late = all.call('seeProfile', {})
    all.backend.answers.seeQuestion = link('ta-IN')
    await all.call('seeQuestion', {})
    answer(yes(profile('ta-IN')))
    await late
    await all.flow.open()
    expect(now(all)).toEqual(['en-IN', 'Send'])
  })

  it('comes back once they go on into the app', async () => {
    const all = family({ forLinks: [] })
    all.backend.answers.seeQuestion = link('ta-IN')
    await all.call('seeQuestion', {})
    all.backend.answers.seeProfile = yes(profile('ta-IN'))
    await all.call('seeProfile', {})
    await vi.waitFor(() => {
      expect(now(all)).toEqual(['ta-IN', 'அ'])
    })
    expect(tags(all)).toEqual(['en-IN', 'ta-IN', 'hi-IN'])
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
