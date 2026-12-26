import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../../web/src/flows/ask'
import { createGathering } from '../../web/src/flows/gathering'
import { createListen } from '../../web/src/flows/listen'
import { createPosting } from '../../web/src/flows/posting'
import { createThing } from '../../web/src/flows/thing'
import { fakeMicrophone, fakeSound, no, scripted, yes } from '../support/flows'

const NOW = new Date('2026-12-26T10:32:00Z')
const OPENS = '2026-12-26T10:42:00.000Z'
const NEARLY = new Date('2026-12-26T10:41:55Z')
const AFTER = new Date('2026-12-26T10:43:00Z')
const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }
const HOME = {
  ...{ id: 'home', name: 'Raman family' },
  members: [
    { ...ARJUN, role: 'core', callName: null },
    { id: 'raman', name: 'Raman', callName: 'Appa', role: 'relative', joined: true },
  ],
}
const list = (...items: unknown[]) => yes({ items, next: null })
const done = yes({ done: true })
const people = { seeProfile: yes(ARJUN), seeCircles: list(HOME), seeCircle: yes(HOME), seeNews: list() }
const limits = { seeLimits: yes({ messageSeconds: 60, storySeconds: 300 }), seeConsents: list() }
const wait = { circleId: 'home', opensAt: OPENS }
const phone = { put: () => Promise.resolve(true), listen: fakeMicrophone().listen, sound: fakeSound }

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('after sharing something that waits', () => {
  async function shared(answers: object) {
    const backend = scripted({ ...people, ...limits, ...answers })
    const flow = createPosting({ call: backend.call, ...phone, start: { circleId: 'home' } })
    await flow.open()
    flow.write('Diya can swim')
    await flow.send()
    return { flow, backend }
  }
  const post = { id: 'p', waits: [wait] }

  it('says when it opens, and its writer can stop it at once', async () => {
    const { flow, backend } = await shared({ createPost: yes(post), unsharePost: done })
    expect(flow.now()).toMatchObject({ show: 'shared', things: [{ waits: [wait], stopping: { is: 'no' } }] })
    await flow.stopSharing('p')
    expect(backend.asked.at(-1)).toEqual({ name: 'unsharePost', input: { postId: 'p', circleId: 'home' } })
    expect(flow.now()).toMatchObject({ things: [{ waits: [], stopping: { is: 'stopped', how: 'unseen' } }] })
    await flow.stopSharing('p')
    expect(backend.times('unsharePost')).toBe(1)
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('promises nothing when it may just have opened', async () => {
    const { flow } = await shared({ createPost: yes(post), unsharePost: done })
    vi.setSystemTime(NEARLY)
    await flow.stopSharing('p')
    expect(flow.now()).toMatchObject({ things: [{ stopping: { is: 'stopped', how: 'taken_back' } }] })
    flow.close()
  })

  it('looks again, and offers nothing to stop once it is open', async () => {
    const { flow } = await shared({ createPost: yes(post), seePost: yes({ id: 'p' }) })
    await vi.advanceTimersByTimeAsync(15_000)
    expect(flow.now()).toMatchObject({ things: [{ waits: [] }] })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('takes a letter back before its reader hears of it, and stays when there was no answer', async () => {
    const letter = yes({ id: 'l', deliveries: [], opensAt: OPENS })
    const { flow, backend } = await shared({ createPost: no('offline'), sendLetter: letter })
    flow.when({ is: 'slow_post' })
    await flow.send()
    expect(flow.now()).toMatchObject({ things: [{ kind: 'letter', waits: [wait] }] })
    await flow.stopSharing('l')
    expect(flow.now()).toMatchObject({ things: [{ waits: [wait], stopping: { is: 'refused', why: 'offline' } }] })
    backend.answers.takeBackLetter = no('letter_landed')
    await flow.stopSharing('l')
    expect(flow.now()).toMatchObject({ things: [{ stopping: { is: 'refused', why: 'too_late' } }] })
    backend.answers.takeBackLetter = done
    await flow.stopSharing('l')
    expect(flow.now()).toMatchObject({ things: [{ stopping: { is: 'stopped' } }] })
    flow.close()
  })
})

describe('after asking for a child', () => {
  const question = { id: 'q', threadId: 't', kind: 'question', author: { personId: 'arjun' }, opensAt: OPENS }
  const asked = yes({ thread: { id: 't', turns: [question] }, linkUrl: 'https://anvaya.test/a#x', expiresAt: null })

  async function sent(answers: object) {
    const backend = scripted({ ...people, ...limits, ask: asked, ...answers })
    const flow = createAsk({ call: backend.call, ...phone })
    await flow.open()
    const now = flow.now()
    if (now.show !== 'question') throw new Error(`It shows ${now.show}`)
    flow.choose(now.people[0] ?? null)
    flow.write('Were you afraid of the dark too?')
    await flow.send()
    return { backend, flow }
  }

  it('says when it opens, and whoever asked can stop it, and then nothing leads to it', async () => {
    const { backend, flow } = await sent({ deleteTurn: done })
    expect(flow.now()).toMatchObject({ show: 'sent', opensAt: OPENS, stopping: { is: 'no' } })
    await flow.stopQuestion()
    expect(backend.asked.at(-1)).toEqual({ name: 'deleteTurn', input: { turnId: 'q' } })
    expect(flow.now()).toMatchObject({ show: 'stopped', how: 'unseen' })
    expect(flow.now()).not.toHaveProperty('linkUrl')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says that it was too late when it has opened', async () => {
    const { flow } = await sent({ deleteTurn: no('not_found'), seeThread: yes({ id: 't', turns: [{ id: 'q' }] }) })
    await flow.stopQuestion()
    expect(flow.now()).toMatchObject({ show: 'sent', opensAt: null, stopping: { is: 'refused', why: 'too_late' } })
    flow.close()
  })

  it('can be stopped where it is listened to, and in its gathering', async () => {
    const thread = { id: 't', circleId: 'home', askedBy: { personId: 'arjun' }, teller: { personId: 'raman' } }
    const [waiting, first] = [
      { ...thread, turns: [question] },
      { ...thread, id: 'first', turns: [] },
    ]
    const both = yes({
      id: 'g',
      circleId: 'home',
      threads: [first, waiting],
      waitingFor: [{ threadId: 't', teller: thread.teller }],
    })
    const backend = scripted({ ...people, seeThread: yes(waiting), seeGathering: both, deleteTurn: done })
    const listening = createListen({ call: backend.call, threadId: 't' as never, sound: fakeSound })
    await listening.open()
    await listening.stopQuestion()
    expect(listening.now()).toEqual({ show: 'stopped', how: 'unseen' })

    const gathering = createGathering({ call: backend.call, threadId: 'first' as never, sound: fakeSound })
    await gathering.open()
    expect(gathering.now()).toMatchObject({ data: { parts: [{}, { mayHandOver: false }] } })
    backend.answers.seeGathering = yes({ id: 'g', circleId: 'home', threads: [first], waitingFor: [] })
    await gathering.stopQuestion('q' as never)
    expect(gathering.now()).toMatchObject({ data: { parts: [{}], doing: { is: 'stopped', how: 'unseen' } } })
    gathering.close()

    // Looking again would only find nothing.
    backend.answers.seeGathering = yes({ id: 'g', circleId: 'home', threads: [waiting], waitingFor: [] })
    const alone = createGathering({ call: backend.call, threadId: 't' as never, sound: fakeSound })
    await alone.open()
    backend.answers.seeGathering = no('not_found')
    await alone.stopQuestion('q' as never)
    expect(alone.now()).toMatchObject({ show: 'ready', data: { doing: { is: 'stopped' } } })
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('sharing something of their own', () => {
  const sharing = { people: [], hasChild: false, isShared: false, opensAt: OPENS, mark: 'mark' }
  async function thing(which: object, answers: object) {
    const backend = scripted({ ...people, ...answers })
    const flow = createThing(backend.call, which as never, 10_000)
    await flow.open()
    return { backend, flow }
  }

  it('shows who would see a memory before their yes, and shares it with that mark', async () => {
    const memory = { id: 'm', circles: [] }
    const { backend, flow } = await thing(
      { kind: 'memory', id: 'm' },
      { seeMemory: yes(memory), seeMemorySharing: yes(sharing), shareMemory: done, unshareMemory: done },
    )
    expect(await flow.lookAtSharing('home' as never)).toEqual(sharing)
    expect(backend.times('shareMemory')).toBe(0)
    backend.answers.seeMemory = yes({ ...memory, circles: ['home'], waits: [wait] })
    await flow.share('home' as never, 'mark')
    const input = { memoryId: 'm', circleId: 'home' }
    expect(backend.asked).toContainEqual({ name: 'shareMemory', input: { ...input, mark: 'mark' } })
    expect(flow.now()).toMatchObject({ data: { thing: { memory: { waits: [wait] } }, doing: { is: 'nothing' } } })
    await flow.share('home' as never, null)
    expect(backend.asked).toContainEqual({ name: 'unshareMemory', input })
    expect(flow.now()).toMatchObject({ data: { doing: { is: 'stopped', circleId: 'home', how: 'unseen' } } })
    flow.close()
  })

  it('says that it is gone for everybody there when others could see it already', async () => {
    const seePost = yes({ id: 'p', circles: ['home'] })
    const { flow } = await thing({ kind: 'post', id: 'p' }, { seePost, unsharePost: done })
    await flow.share('home' as never, null)
    expect(flow.now()).toMatchObject({ data: { doing: { is: 'stopped', how: 'gone' } } })
    flow.close()
  })

  it('says of a letter that nobody saw it, only while that is sure', async () => {
    const seeLetter = yes({ id: 'l', deliveries: [{ status: 'on_its_way' }], opensAt: OPENS })
    const answers = { seeLetter, takeBackLetter: done }
    const early = await thing({ kind: 'letter', id: 'l' }, answers)
    await early.flow.takeAway()
    expect(early.flow.now()).toMatchObject({ data: { doing: { is: 'taken_away', how: 'unseen' } } })
    const late = await thing({ kind: 'letter', id: 'l' }, answers)
    vi.setSystemTime(AFTER)
    await late.flow.takeAway()
    expect(late.flow.now()).toMatchObject({ data: { doing: { is: 'taken_away', how: 'taken_back' } } })
  })
})
