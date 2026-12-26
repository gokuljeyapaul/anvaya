import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCircle } from '../../web/src/flows/circle'
import { createFile } from '../../web/src/flows/file'
import { createListen } from '../../web/src/flows/listen'
import { createSounds } from '../../web/src/flows/sounds'
import { createThing } from '../../web/src/flows/thing'
import { fakeSound, no, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun' }
const APPA = { personId: 'raman', name: 'Appa' }
const post = (id: string, more = {}) => ({ id, kind: 'post', from: APPA, turn: null, post: { id }, ...more })
/** A question with all that belongs to it, where `latest` brought it. */
const gathered = (id: string, latest: string, more = {}) => ({
  ...{ id, kind: 'question', from: APPA, post: null, turn: { threadId: `${id}-1`, turnId: 'q' }, arrivedAt: latest },
  ...{ gathering: { gatheringId: id, waitingFor: [], latest: { threadId: `${id}-${latest}` } }, ...more },
})
const list = (items: unknown[], next: string | null = null) => yes({ items, next })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe("a circle's timeline", () => {
  function open(answers: object) {
    const backend = scripted({
      ...{ seeProfile: yes(ARJUN), seeCircle: yes({ id: 'circle', members: [] }) },
      ...answers,
    })
    const flow = createCircle({ call: backend.call, circleId: 'circle' as never, everyMs: 1000 })
    const seen = () => {
      const now = flow.now()
      return now.show === 'ready' ? now.data : null
    }
    const ids = () => seen()?.timeline.map(({ entry }) => entry.id)
    return { backend, flow, seen, ids }
  }

  it('says what is new, of every kind, and asks for nothing one by one', async () => {
    const { backend, flow, seen, ids } = open({
      seeCircleTimeline: list([
        ...[gathered('a', '2', { isNew: true }), gathered('b', '1', { isNew: false })],
        ...[post('p1', { isNew: true }), post('p2', { isNew: false })],
      ]),
    })
    await flow.open()
    expect(ids()).toEqual(['a', 'b', 'p1', 'p2'])
    expect(seen()?.timeline.map(({ isNew }) => isNew)).toEqual([true, false, true, false])
    expect(backend.asked.map(({ name }) => name).toSorted()).toEqual([
      'seeCircle',
      'seeCircleChildren',
      'seeCircleTimeline',
      'seeProfile',
    ])
    flow.close()
  })

  it('loses nothing when a gathering comes up from below', async () => {
    const { flow, backend, ids } = open({ seeCircleTimeline: list([post('p4'), post('p3'), gathered('a', '1')], 'x') })
    await flow.open()
    // Between it and p4 more may have come than this page shows.
    backend.answers.seeCircleTimeline = list([post('p9'), gathered('a', '2')], 'before a')
    await vi.advanceTimersByTimeAsync(1000)
    expect(ids()).toEqual(['p9', 'a'])
    backend.answers.seeCircleTimeline = list([post('p9'), gathered('a', '2'), post('p4')])
    await flow.more()
    expect(ids()).toEqual(['p9', 'a', 'p4'])
    flow.close()
  })

  it('goes further back, and keeps that when something new comes', async () => {
    const { flow, backend, seen, ids } = open({ seeCircleTimeline: list([post('p4'), post('p3')], 'before p3') })
    await flow.open()
    expect(seen()?.more).toBe('there')
    backend.answers.seeCircleTimeline = no('offline')
    await flow.more()
    expect(seen()?.more).toBe('failed')
    backend.answers.seeCircleTimeline = list([post('p2'), post('p1')])
    await flow.more()
    expect(backend.asked.at(-1)?.input).toMatchObject({ before: 'before p3' })
    expect([ids(), seen()?.more]).toEqual([['p4', 'p3', 'p2', 'p1'], 'none'])

    backend.answers.seeCircleTimeline = list([post('p5'), post('p4')], 'before p4')
    await vi.advanceTimersByTimeAsync(1000)
    // p3 is still there, because this page doesn't reach that far.
    expect(ids()).toEqual(['p5', 'p4', 'p3', 'p2', 'p1'])
    expect(seen()?.more).toBe('none')
    flow.close()
  })

  it('forgets what was taken away, and starts again when too much came at once', async () => {
    const { flow, backend, seen, ids } = open({ seeCircleTimeline: list([post('p3'), post('p2'), post('p1')]) })
    await flow.open()
    backend.answers.seeCircleTimeline = list([post('p3'), post('p1')])
    await vi.advanceTimersByTimeAsync(1000)
    expect(ids()).toEqual(['p3', 'p1'])
    backend.answers.seeCircleTimeline = list([post('p9'), post('p8')], 'before p8')
    await vi.advanceTimersByTimeAsync(1000)
    expect([ids(), seen()?.more]).toEqual([['p9', 'p8'], 'there'])
    flow.close()
  })
})

describe("taking off somebody's bad tag", () => {
  async function kept(answer: object) {
    const members = (tag: object | null) => [{ id: 'raman', name: 'Raman', tag }]
    const answers: Record<string, unknown> = {
      ...{ seeProfile: yes(ARJUN), seeCircle: yes({ id: 'circle', members: members({ id: 't', words: 'Old fool' }) }) },
      ...{ seeCircleTimeline: list([]), seeCircleChildren: list([]), takeOutTag: answer },
    }
    const backend = scripted(answers)
    const flow = createCircle({ call: backend.call, circleId: 'circle' as never, everyMs: 1000 })
    await flow.open()
    const now = () => (flow.now() as { data: { circle: { members: unknown[] }; tagOff: unknown } }).data
    const goes = () => (backend.answers.seeCircle = yes({ id: 'circle', members: members(null) }))
    return { backend, flow, now, goes }
  }

  it('takes it off, and shows the circle without it at once', async () => {
    const { backend, flow, now, goes } = await kept(yes({ done: true }))
    expect(now().tagOff).toBeNull()
    goes()
    const taking = flow.takeOffTag('raman' as never)
    expect(now().tagOff).toEqual({ personId: 'raman', is: 'working' })
    expect(await flow.takeOffTag('raman' as never)).toBe(false)
    expect(await taking).toBe(true)
    expect(now()).toMatchObject({ tagOff: { personId: 'raman', is: 'done' }, circle: { members: [{ tag: null }] } })
    expect(backend.asked.filter(({ name }) => name === 'takeOutTag')).toEqual([
      { name: 'takeOutTag', input: { circleId: 'circle', personId: 'raman' } },
    ])
    flow.close()
  })

  it.each([
    ['not_found', 'not_found'],
    ['offline', 'offline'],
  ])('says so when it could not: %s', async (error, is) => {
    const { flow, now } = await kept(no(error))
    expect(await flow.takeOffTag('raman' as never)).toBe(false)
    expect(now().tagOff).toEqual({ personId: 'raman', is })
    flow.close()
  })

  it('looks again when it was gone already', async () => {
    const { flow, now, goes } = await kept(no('not_found'))
    goes()
    await flow.takeOffTag('raman' as never)
    expect(now().circle.members).toEqual([{ id: 'raman', name: 'Raman', tag: null }])
    flow.close()
  })
})

describe('one thing by itself', () => {
  const circles = list([{ id: 'c', members: [{ id: 'raman', callName: 'Appa' }] }])

  it('comes with whoever looks and the names of everybody', async () => {
    const backend = scripted({ seeProfile: yes(ARJUN), seeCircles: circles, seePost: yes({ id: 'p1' }) })
    const flow = createThing(backend.call, { kind: 'post', id: 'p1' as never })
    await flow.open()
    expect(flow.now()).toMatchObject({
      show: 'ready',
      data: { me: ARJUN, members: [{ id: 'raman' }], thing: { kind: 'post', post: { id: 'p1' } } },
    })
    flow.close()
  })

  it('that is gone says so', async () => {
    const backend = scripted({ seeProfile: yes(ARJUN), seeCircles: circles, seeLetter: no('not_found') })
    const flow = createThing(backend.call, { kind: 'letter', id: 'l' as never })
    await flow.open()
    expect(flow.now()).toEqual({ show: 'not_found' })
  })
})

describe('opening something', () => {
  const people = { seeProfile: yes(ARJUN), seeCircles: list([]) }
  const things = [
    ...[
      { kind: 'post', asks: 'seePost' },
      { kind: 'letter', asks: 'seeLetter' },
    ],
    { kind: 'memory', asks: 'seeMemory' },
  ]
  const looksAt = (backend: ReturnType<typeof scripted>, which = { kind: 'post', id: 'x' }) =>
    createThing(backend.call, which as never, 1000)
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it.each(things)('says once that a $kind was seen', async ({ kind, asks }) => {
    const backend = scripted({ ...people, [asks]: yes({ id: 'x' }), markSeen: yes({ done: true }) })
    const flow = looksAt(backend, { kind, id: 'x' })
    await flow.open()
    await vi.advanceTimersByTimeAsync(3000)
    const marked = backend.asked.filter(({ name }) => name === 'markSeen')
    expect(marked.map(({ input }) => input)).toEqual([{ what: { kind, id: 'x' } }])
    flow.close()
  })

  it('says it again later when that did not arrive, and shows it all the same', async () => {
    const backend = scripted({ ...people, seePost: yes({ id: 'x' }) })
    const flow = looksAt(backend)
    await flow.open()
    await settle()
    expect(flow.now()).toMatchObject({ show: 'ready' })
    backend.answers.markSeen = yes({ done: true })
    await vi.advanceTimersByTimeAsync(3000)
    expect(backend.times('markSeen')).toBe(2)
    flow.close()
  })

  it('says nothing of what never came, or came after they had gone', async () => {
    const lost = scripted({ ...people, seePost: no('offline'), markSeen: yes({ done: true }) })
    const flow = looksAt(lost)
    await flow.open()
    flow.close()
    const late = scripted({ ...people, seePost: yes({ id: 'x' }), markSeen: yes({ done: true }) })
    const left = looksAt(late)
    const opening = left.open()
    left.close()
    await opening
    await settle()
    expect([lost.times('markSeen'), late.times('markSeen')]).toEqual([0, 0])
  })
})

describe('a file', () => {
  const file = (more: object) => yes({ id: 'm', status: 'ready', url: 'https://files.test/m', ...more })

  it('is asked for again until it is ready, and gets a new address when the old one has run out', async () => {
    const backend = scripted({ seeMedia: file({ status: 'waiting', url: null }) })
    const flow = createFile(backend.call, 'm' as never)
    await flow.open()
    expect(flow.now()).toEqual({ is: 'waiting' })
    backend.answers.seeMedia = file({})
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toEqual({ is: 'ready', url: 'https://files.test/m' })
    backend.answers.seeMedia = file({ url: 'https://files.test/new' })
    await flow.broken()
    expect(flow.now()).toEqual({ is: 'ready', url: 'https://files.test/new' })
    // It isn't the address then.
    await flow.broken()
    expect(flow.now()).toEqual({ is: 'failed' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('that was held or refused is gone, and nothing asks again', async () => {
    for (const seeMedia of [no('not_found'), file({ status: 'refused', url: null })]) {
      const flow = createFile(scripted({ seeMedia }).call, 'm' as never)
      await flow.open()
      expect(flow.now()).toEqual({ is: 'gone' })
      expect(vi.getTimerCount()).toBe(0)
    }
  })

  it('a voice plays from a fresh address, or says that it is still being made ready', async () => {
    const backend = scripted({ seeMedia: file({ status: 'waiting', url: null }) })
    const sound = fakeSound()
    const sounds = createSounds(backend.call, () => sound)
    await sounds.play('m' as never)
    expect(sounds.now()).toMatchObject({ is: 'failed', why: 'still_working' })
    backend.answers.seeMedia = file({})
    void sounds.play('m' as never)
    await vi.advanceTimersByTimeAsync(0)
    expect(sound).toMatchObject({ isPlaying: true, src: 'https://files.test/m' })
    sounds.close()
    expect(sound.isPlaying).toBe(false)
  })
})

describe('what was typed', () => {
  const typed = (id: string, kind: string, author = APPA) => ({ id, kind, author, text: 'Words', hasAudio: false })
  const spoken = (id: string, kind: string) => ({ ...typed(id, kind), hasAudio: true })
  const kavya = { personId: 'kavya', name: 'Kavya' }

  function looksAt(turns: unknown[], unheard: string[], me = ARJUN) {
    const backend = scripted({
      ...{ seeProfile: yes(me), markHeard: yes({ done: true }), play: yes({ url: 'https://files.test/r' }) },
      seeThread: yes({ id: 't', circleId: 'c', askedBy: { personId: 'arjun' }, teller: APPA, turns }),
      seeNews: list([{ threadId: 'other', turnId: 'x' }, ...unheard.map((turnId) => ({ threadId: 't', turnId }))]),
    })
    const sound = fakeSound()
    const flow = createListen({ call: backend.call, threadId: 't' as never, sound: () => sound })
    const marked = () => backend.asked.filter(({ name }) => name === 'markHeard').map(({ input }) => input)
    return { flow, sound, marked }
  }
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it('is no longer new once it was shown, also when the story was heard before', async () => {
    const { flow, marked } = looksAt([spoken('s', 'story'), typed('r', 'reply', kavya)], ['r'])
    await flow.open()
    await settle()
    await flow.open()
    await settle()
    expect(marked()).toEqual([{ threadId: 't', turnId: 'r' }])
  })

  it('stays new while there is a voice to hear, and not after it', async () => {
    const { flow, sound, marked } = looksAt([spoken('s', 'story'), spoken('r', 'reply')], ['r'])
    await flow.open()
    await settle()
    expect(marked()).toEqual([])
    void flow.play('r' as never)
    await settle()
    sound.end()
    await settle()
    expect(marked()).toEqual([{ threadId: 't', turnId: 'r' }])
  })

  it('stays new while it is their turn to answer', async () => {
    const raman = { id: 'raman', name: 'Raman' }
    const { flow, marked } = looksAt([typed('q', 'question', kavya)], ['q'], raman)
    await flow.open()
    await settle()
    expect(marked()).toEqual([])
    flow.close()
  })
})
