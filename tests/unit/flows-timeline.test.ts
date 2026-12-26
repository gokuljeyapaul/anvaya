import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNewMemory, isReadyToKeep } from '../../web/src/flows/new-memory'
import { createTimeline, daysOf, whoHas } from '../../web/src/flows/timeline'
import { no, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun' }
const post = (id: string) => ({ id, kind: 'post', from: { personId: 'arjun', name: 'Arjun' }, turn: null })
const list = (items: unknown[], next: string | null = null) => yes({ items, next })
const JUNE = { year: 1974, month: 6 }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the days that a date stands for', () => {
  it.each([
    [{ year: 1974 }, '1974-01-01', '1974-12-31'],
    [JUNE, '1974-06-01', '1974-06-30'],
    [{ year: 2024, month: 2 }, '2024-02-01', '2024-02-29'],
    [{ year: 1974, month: 6, day: 2 }, '1974-06-02', '1974-06-02'],
    [{ year: 74, month: 2 }, '0074-02-01', '0074-02-28'],
  ])('%o begins and ends', (happened, from, to) => {
    expect(daysOf(happened)).toEqual({ from, to })
  })
})

describe("one's own timeline", () => {
  function open(answers: object) {
    const members = [{ id: 'raman', callName: 'Appa' }]
    const backend = scripted({
      ...{ seeProfile: yes(ARJUN), seeCircles: list([{ id: 'c', members }]), seeNews: list([]), ...answers },
    })
    const flow = createTimeline({ call: backend.call, everyMs: 1000 })
    const seen = () => {
      const now = flow.now()
      return now.show === 'ready' ? now.data : null
    }
    const ids = () => seen()?.timeline.map(({ entry }) => entry.id)
    const last = () => backend.asked.findLast(({ name }) => name === 'seeTimeline')?.input
    return { backend, flow, seen, ids, last }
  }

  it('has everything of theirs, with the names of everybody in their circles, and goes further back', async () => {
    const { flow, backend, seen, ids, last } = open({ seeTimeline: list([post('b')], 'before b') })
    await flow.open()
    expect(seen()).toMatchObject({ me: ARJUN, members: [{ id: 'raman' }], more: 'there', looking: 'nothing' })
    expect(seen()?.search).toEqual({ by: 'arrived', on: null })
    expect(last()).toEqual({ order: 'arrived' })
    backend.answers.seeTimeline = list([post('a')])
    await flow.more()
    expect(last()).toEqual({ order: 'arrived', before: 'before b' })
    expect([ids(), seen()?.more]).toEqual([['b', 'a'], 'none'])
    flow.close()
  })

  it('finds a day, also when it is only known by its month, and keeps the days when going on', async () => {
    const { flow, backend, seen, ids, last } = open({ seeTimeline: list([post('b')]) })
    await flow.open()
    backend.answers.seeTimeline = list([post('mango')], 'x')
    const finding = flow.find({ by: 'happened', on: JUNE })
    expect([ids(), seen()?.looking]).toEqual([[], 'looking'])
    await finding
    const june = { order: 'happened', from: '1974-06-01', to: '1974-06-30' }
    expect([ids(), seen()?.looking, last()]).toEqual([['mango'], 'nothing', june])
    await flow.more()
    expect(last()).toEqual({ ...june, before: 'x' })
    // Looking again by itself stays with what they are looking for.
    await vi.advanceTimersByTimeAsync(1000)
    expect(backend.asked.filter(({ name }) => name === 'seeTimeline').at(-1)?.input).toMatchObject(june)
    flow.close()
  })

  it('never shows what an earlier search brought too late', async () => {
    const { flow, backend, ids } = open({ seeTimeline: list([post('b')]) })
    await flow.open()
    let arrives: (answer: unknown) => void = () => undefined
    backend.answers.seeTimeline = new Promise((resolve) => (arrives = resolve))
    const first = flow.find({ by: 'happened', on: { year: 1960 } })
    backend.answers.seeTimeline = list([post('mango')])
    await flow.find({ by: 'happened', on: JUNE })
    arrives(list([post('too late')]))
    await first
    expect(ids()).toEqual(['mango'])
    flow.close()
  })

  it('says when finding did not work, and not that there is nothing', async () => {
    const { flow, backend, seen } = open({ seeTimeline: list([post('b')]) })
    await flow.open()
    backend.answers.seeTimeline = no('offline')
    await flow.find({ by: 'happened', on: JUNE })
    expect(seen()?.looking).toBe('failed')
    backend.answers.seeTimeline = list([post('mango')])
    await flow.open()
    expect(seen()?.looking).toBe('nothing')
    flow.close()
  })

  it.each([
    [{ private: true }, 'only_me'],
    [{ private: false, post: { check: { status: 'checking', help: false } } }, 'not_yet'],
    [{ private: false, memory: { circles: ['c'], waits: [{ circleId: 'c' }] } }, 'not_yet'],
    [{ private: false, post: { circles: ['c', 'd'], waits: [{ circleId: 'c' }] } }, 'shared'],
    [{ private: false, post: { check: { status: 'fine', help: true } } }, 'shared'],
    [{ private: false, letter: { opensAt: '2026-12-26T10:42:00.000Z' } }, 'not_yet'],
    [{ private: false }, 'shared'],
  ])('tells private and shared apart: %o', (entry, who) => {
    expect(whoHas({ post: null, letter: null, memory: null, ...entry } as never)).toBe(who)
  })
})

describe('a new memory', () => {
  const PHOTO = new File(['a made-up picture'], 'mangoes.jpg', { type: 'image/jpeg' })
  const begin = (answers: object) => {
    const backend = scripted(answers)
    const flow = createNewMemory({ call: backend.call, put: () => Promise.resolve(true) })
    const seen = () => {
      const now = flow.now()
      if (now.show !== 'writing') throw new Error('They are not writing any more')
      return now
    }
    return { backend, flow, seen }
  }

  it('needs a title, and is kept for themselves alone, with its date as rough as they know it', async () => {
    const { backend, flow, seen } = begin({
      ...{
        startMedia: yes({ mediaId: 'photo', uploadUrl: 'https://example.com' }),
        finishMedia: yes({ status: 'ready' }),
      },
      createMemory: yes({ id: 'm1' }),
    })
    flow.write('We climbed over the wall')
    expect(isReadyToKeep(seen())).toBe(false)
    flow.call(' The mango summer ')
    flow.happenedIn(JUNE)
    flow.add([PHOTO, new File([''], 'notes.txt', { type: 'text/plain' })])
    expect(seen()).toMatchObject({ trouble: 'file_refused', files: [{ kind: 'picture' }] })
    expect(isReadyToKeep(seen())).toBe(true)
    await flow.keep()
    expect(backend.asked.at(-1)).toEqual({
      name: 'createMemory',
      input: {
        ...{ title: 'The mango summer', text: 'We climbed over the wall', happened: JUNE, circleIds: [] },
        things: [{ kind: 'media', id: 'photo' }],
        sendId: expect.any(String) as string,
      },
    })
    expect(flow.now()).toEqual({ show: 'kept', memoryId: 'm1' })
  })

  it('loses nothing when it could not be kept', async () => {
    const { flow, seen, backend } = begin({ createMemory: no('sign_in_required') })
    flow.call('The mango summer')
    await flow.keep()
    expect(seen()).toMatchObject({ trouble: 'signed_out', keeping: false, title: 'The mango summer' })
    backend.answers.createMemory = yes({ id: 'm1' })
    await flow.keep()
    expect(flow.now().show).toBe('kept')
  })
})
