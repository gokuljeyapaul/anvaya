import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../../web/src/flows/ask'
import { createChildPosts } from '../../web/src/flows/child-posts'
import { createPosting } from '../../web/src/flows/posting'
import { fakeMicrophone, fakeSound, no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const KUTTIMA = { id: 'k', name: 'Kuttima', ageBand: '4-6' }
const members = [
  { id: 'arjun', name: 'Arjun', role: 'core', joined: true, callName: null },
  { id: 'raman', name: 'Raman', role: 'member', joined: true, callName: 'Appa' },
]
const people = {
  seeProfile: yes({ id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }),
  seeCircles: list({ id: 'home', name: 'Home', members }),
  seeLimits: yes({ messageSeconds: 60, storySeconds: 300 }),
  seeConsents: list(),
  seeChildren: list(KUTTIMA),
}
const phone = { put: () => Promise.resolve(true), listen: fakeMicrophone().listen, sound: fakeSound }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('sharing for a child', () => {
  const opened = async (answers: object = {}, start: object = {}) => {
    const backend = scripted({ ...people, createPost: yes({ id: 'p' }), sendLetter: yes({ id: 'l' }), ...answers })
    const flow = createPosting({ call: backend.call, ...phone, start })
    await flow.open()
    flow.write('Her first tooth')
    const sentWith = (name: string) => backend.asked.find((one) => one.name === name)?.input
    return { flow, sentWith }
  }

  it('is for nobody unless they say so', async () => {
    const { flow, sentWith } = await opened()
    expect(flow.now()).toMatchObject({ children: [KUTTIMA], forChild: null })
    await flow.send()
    expect(sentWith('createPost')).not.toHaveProperty('forChildId')
  })

  it('goes with the child they chose, as a post and as a letter', async () => {
    const { flow, sentWith } = await opened()
    flow.chooseChild('k' as never)
    expect(flow.now()).toMatchObject({ forChild: 'k' })
    await flow.send()
    expect(sentWith('createPost')).toMatchObject({ forChildId: 'k' })
    const later = await opened()
    later.flow.chooseChild('k' as never)
    later.flow.when({ is: 'day', day: '2026-12-29' })
    await later.flow.send()
    expect(later.sentWith('sendLetter')).toMatchObject({ forChildId: 'k' })
  })

  it('begins with the child whose page they came from, and can be for nobody after all', async () => {
    const { flow, sentWith } = await opened({}, { childId: 'k' })
    expect(flow.now()).toMatchObject({ forChild: 'k' })
    flow.chooseChild(null)
    await flow.send()
    expect(sentWith('createPost')).not.toHaveProperty('forChildId')
  })

  it('never forgets silently whom it was for', async () => {
    expect((await opened({ seeChildren: no('offline') }, { childId: 'k' })).flow.now()).toEqual({ show: 'offline' })
    expect((await opened({ seeChildren: list() }, { childId: 'k' })).flow.now()).toEqual({ show: 'not_found' })
    expect((await opened({ seeChildren: no('offline') })).flow.now()).toMatchObject({ show: 'writing', children: [] })
  })
})

describe('asking for a child', () => {
  it('goes with the child, and says when it opens', async () => {
    const opensAt = '2026-12-26T10:10:00Z'
    const thread = { id: 't', turns: [{ id: 'q', kind: 'question', opensAt }] }
    const ask = yes({ thread, linkUrl: 'https://anvaya.test/answer#x', expiresAt: 'soon' })
    const backend = scripted({ ...people, ask })
    const flow = createAsk({ call: backend.call, ...phone, start: { childId: 'k' } })
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'question', children: [KUTTIMA], forChild: 'k' })
    flow.write('What did you play?')
    await flow.send()
    expect(backend.asked.find(({ name }) => name === 'ask')?.input).toMatchObject({ forChildId: 'k' })
    expect(flow.now()).toMatchObject({ show: 'sent', opensAt })
    flow.close()
  })
})

describe('what they shared for one child', () => {
  it('comes a page at a time', async () => {
    const backend = scripted({ seeChildPosts: yes({ items: [{ id: 'new' }], next: 'older' }) })
    const flow = createChildPosts(backend.call, 'k' as never)
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { posts: [{ id: 'new' }], more: 'there' } })
    backend.answers.seeChildPosts = no('offline')
    await flow.more()
    expect(flow.now()).toMatchObject({ data: { posts: [{ id: 'new' }], more: 'failed' } })
    backend.answers.seeChildPosts = list({ id: 'new' }, { id: 'old' })
    await flow.more()
    expect(backend.asked.at(-1)?.input).toEqual({ childId: 'k', before: 'older' })
    expect(flow.now()).toMatchObject({ data: { posts: [{ id: 'new' }, { id: 'old' }], more: 'none' } })
  })
})
