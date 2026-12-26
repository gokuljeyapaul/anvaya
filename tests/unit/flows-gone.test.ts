import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCircle } from '../../web/src/flows/circle'
import { createGathering } from '../../web/src/flows/gathering'
import { createListen } from '../../web/src/flows/listen'
import { createThing } from '../../web/src/flows/thing'
import { fakeSound, no, scripted, yes } from '../support/flows'

const HOME = { id: 'home', name: 'Raman family', members: [] }
const list = (...items: unknown[]) => yes({ items, next: null })
const done = yes({ done: true })
const me = yes({ id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true })
const people = { seeProfile: me, seeCircles: list(HOME), seeCircle: yes(HOME), seeNews: list() }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('what is taken away while somebody looks at it', () => {
  const story = {
    ...{ id: 's', kind: 'story', hasAudio: true, text: null, understanding: null, speakerConfirmed: true },
    author: { personId: 'raman' },
  }
  const thread = {
    ...{ id: 't', circleId: 'home', askedBy: { personId: 'arjun' }, teller: { personId: 'raman' } },
    turns: [story],
  }
  const gathering = (...threads: unknown[]) => yes({ id: 'g', circleId: 'home', threads, waitingFor: [] })

  it('is gone, and not a page that was never there, and nothing asks again', async () => {
    const backend = scripted({ ...people, seePost: yes({ id: 'p' }) })
    const flow = createThing(backend.call, { kind: 'post', id: 'p' as never }, 10_000)
    await flow.open()
    backend.answers.seePost = no('not_found')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toEqual({ show: 'gone' })
    expect(vi.getTimerCount()).toBe(0)
    await flow.open()
    expect(flow.now()).toEqual({ show: 'gone' })
  })

  it('is gone at once when they do something with it', async () => {
    const backend = scripted({ ...people, seePost: yes({ id: 'p' }), changePost: no('not_found') })
    const flow = createThing(backend.call, { kind: 'post', id: 'p' as never })
    await flow.open()
    backend.answers.seePost = no('not_found')
    await flow.change({ text: 'Other words' })
    expect(flow.now()).toEqual({ show: 'gone' })
    flow.close()
  })

  it.each(['listen', 'gathering'])('stops playing on the page of a story: %s', async (page) => {
    const play = yes({ url: 'https://files.test/s' })
    const answers = { seeThread: yes(thread), seeGathering: gathering(thread), play, markHeard: done }
    const backend = scripted({ ...people, ...answers })
    const sound = fakeSound()
    const needs = { call: backend.call, threadId: 't' as never, sound: () => sound }
    const flow = page === 'listen' ? createListen(needs) : createGathering(needs)
    await flow.open()
    void flow.play('s' as never)
    await vi.advanceTimersByTimeAsync(0)
    expect(sound.isPlaying).toBe(true)
    backend.answers.seeThread = backend.answers.seeGathering = no('not_found')
    await vi.advanceTimersByTimeAsync(15_000)
    expect(flow.now()).toEqual({ show: 'gone' })
    // Its address goes too.
    expect(sound).toMatchObject({ isPlaying: false, src: '' })
    flow.close()
  })

  it('stops playing when only that part of a gathering went', async () => {
    const side = { ...thread, id: 'side', sideOf: 't', turns: [{ ...story, id: 'other' }] }
    const play = yes({ url: 'https://files.test/s' })
    const backend = scripted({ ...people, seeGathering: gathering(thread, side), play })
    const sound = fakeSound()
    const flow = createGathering({ call: backend.call, threadId: 't' as never, sound: () => sound })
    await flow.open()
    void flow.play('other' as never)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(sound.isPlaying).toBe(true)
    backend.answers.seeGathering = gathering(thread)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(sound).toMatchObject({ isPlaying: false, src: '' })
    expect(flow.now()).toMatchObject({ show: 'ready', data: { parts: [{}] } })
    flow.close()
  })

  it('goes from the older part of a timeline too', async () => {
    let all = ['p6', 'p5', 'p4', 'p3', 'p2', 'p1']
    const backend = scripted(people)
    const call: typeof backend.call = (name, input) => {
      if (name !== 'seeCircleTimeline') return backend.call(name, input)
      const { before } = input as { before?: string }
      const from = before === undefined ? 0 : all.findIndex((id) => id < before)
      const items = from < 0 ? [] : all.slice(from, from + 2).map((id) => ({ id, kind: 'post', arrivedAt: id }))
      const last = items.at(-1)?.id
      return Promise.resolve(yes({ items, next: last !== undefined && last > 'p1' ? last : null }) as never)
    }
    const flow = createCircle({ call, circleId: 'home' as never, everyMs: 1000 })
    const ids = () => {
      const now = flow.now()
      return now.show === 'ready' ? now.data.timeline.map(({ entry }) => entry.id) : []
    }
    await flow.open()
    await flow.more()
    expect(ids()).toEqual(['p6', 'p5', 'p4', 'p3'])
    all = all.filter((id) => id !== 'p3')
    await vi.advanceTimersByTimeAsync(1000)
    expect(ids()).not.toContain('p3')
    expect(ids().slice(0, 3)).toEqual(['p6', 'p5', 'p4'])
    await flow.more()
    expect(ids()).toEqual(['p6', 'p5', 'p4', 'p2', 'p1'])
    flow.close()
  })
})
