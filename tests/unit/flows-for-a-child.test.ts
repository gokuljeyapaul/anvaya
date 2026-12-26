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

describe('a circle where the child is not allowed', () => {
  const meera = { personId: 'meera', name: 'Meera', hasAgreed: true }
  const notHere = {
    ...{ createPost: no('child_not_allowed_here'), ask: no('child_not_allowed_here') },
    ...{ seeChildCircles: list(), seeParents: list({ personId: 'arjun', name: 'Arjun', hasAgreed: true }) },
    allowChild: yes({ done: true }),
  }
  const start = { childId: 'k' }

  it('is said with whose yes is missing, and goes after their own', async () => {
    const backend = scripted({ ...people, ...notHere })
    const flow = createPosting({ call: backend.call, ...phone, start })
    await flow.open()
    flow.write('Her first tooth')
    await flow.send()
    const missing = { circleId: 'home', needsMyYes: true, waitsFor: [] }
    expect(flow.now()).toMatchObject({ trouble: 'child_not_allowed', notAllowed: [missing], words: 'Her first tooth' })
    expect(backend.times('allowChild')).toBe(0)
    backend.answers.createPost = yes({ id: 'p' })
    await flow.allowChild()
    expect(backend.asked).toContainEqual({ name: 'allowChild', input: { childId: 'k', circleId: 'home' } })
    expect(flow.now()).toMatchObject({ show: 'shared' })
    flow.close()
  })

  it('waits for the other parent, and their own yes is not asked for twice', async () => {
    const waiting = { circleId: 'home', name: 'Home', isAllowed: false, saidYes: true, waitsFor: [meera] }
    const backend = scripted({ ...people, ...notHere, seeChildCircles: list(waiting) })
    const flow = createAsk({ call: backend.call, ...phone, start })
    await flow.open()
    flow.write('What did you play?')
    await flow.send()
    const missing = { circleId: 'home', needsMyYes: false, waitsFor: [{ personId: 'meera', name: 'Meera' }] }
    expect(flow.now()).toMatchObject({ trouble: 'child_not_allowed', notAllowed: [missing] })
    await flow.allowChild()
    expect([backend.times('allowChild'), backend.times('ask')]).toEqual([0, 1])
    flow.chooseChild(null)
    expect(flow.now()).toMatchObject({ trouble: null, notAllowed: [] })
  })

  it('never gets a yes that was meant for another one', async () => {
    const circles = list({ id: 'home', name: 'Home', members }, { id: 'school', name: 'School', members })
    const backend = scripted({ ...people, ...notHere, seeCircles: circles })
    const flow = createPosting({ call: backend.call, ...phone, start: { ...start, circleId: 'home' } })
    await flow.open()
    flow.write('Her first tooth')
    await flow.send()
    flow.choose('school' as never)
    flow.choose('home' as never)
    await flow.allowChild()
    expect(backend.times('allowChild')).toBe(0)
  })

  it('stays as it is when the yes did not arrive', async () => {
    const backend = scripted({ ...people, ...notHere, allowChild: no('circle_without_children') })
    const flow = createPosting({ call: backend.call, ...phone, start })
    await flow.open()
    flow.write('Her first tooth')
    await flow.send()
    await flow.allowChild()
    expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'without_children', sending: false })
    expect(backend.times('createPost')).toBe(1)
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
