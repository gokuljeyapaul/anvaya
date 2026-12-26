import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../../web/src/flows/ask'
import { createGathering } from '../../web/src/flows/gathering'
import { createSide } from '../../web/src/flows/side'
import { fakeMicrophone, fakeSound, no, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }
const [asker, appa, paati] = ['arjun', 'raman', 'kamala'].map((personId) => ({ personId, name: personId }))
const list = (items: unknown[]) => yes({ items, next: null })
const turn = (id: string, kind: string, more = {}) => ({
  id,
  kind,
  text: id,
  hasAudio: false,
  understanding: null,
  ...more,
})
const told = { hasAudio: true, text: null, speakerConfirmed: true }
const first = {
  ...{ id: 't1', circleId: 'home', askedBy: asker, teller: appa },
  turns: [turn('q1', 'question'), turn('s1', 'story', told)],
}
const side = { ...first, id: 't2', askedBy: paati, teller: paati, sideOf: 't1', turns: [turn('s2', 'story', told)] }
const further = { ...first, id: 't3', turns: [turn('q3', 'question')] }
const gathering = (threads: unknown[], more = {}) =>
  yes({ id: 'g', circleId: 'home', threads, waitingFor: [], startedFrom: null, ledTo: [], ...more })
const members = [
  { id: 'arjun', name: 'Arjun', role: 'core', joined: true },
  { id: 'raman', name: 'Raman', callName: 'Appa', role: 'relative', joined: false },
  { id: 'kamala', name: 'Kamala', callName: 'Paati', role: 'relative', joined: true },
]

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a question that gathers the family', () => {
  function open(answers: object, me: object = ARJUN) {
    const backend = scripted({
      ...{ seeProfile: yes(me), seeCircle: yes({ id: 'home', members }), markHeard: yes({ done: true }) },
      ...{ seeNews: list([]), play: yes({ url: 'https://files.test/s' }), ...answers },
    })
    const sound = fakeSound()
    const flow = createGathering({ call: backend.call, threadId: 't1' as never, sound: () => sound })
    const seen = () => {
      const now = flow.now()
      if (now.show !== 'ready') throw new Error(`It shows ${now.show}`)
      return now.data
    }
    return { backend, sound, flow, seen }
  }

  it('says who is waited for, and what the person looking may do', async () => {
    const waitingFor = [{ threadId: 't3', teller: appa }]
    const seeGathering = gathering([first, side, further], { waitingFor })
    const { flow, seen } = open({ seeGathering })
    await flow.open()
    expect(seen()).toMatchObject({ mayAskFurther: true, mayAddSide: true, waitsForMe: null, members })
    expect(seen().parts.map(({ mayLeave }) => mayLeave)).toEqual([false, true, false])
    expect(seen().parts.map(({ isWaiting }) => isWaiting)).toEqual([false, false, true])
    flow.close()

    const his = open({ seeGathering }, { ...ARJUN, id: 'raman' })
    await his.flow.open()
    expect(his.seen()).toMatchObject({ mayAskFurther: false, waitsForMe: { threadId: 't3' } })
    expect(his.seen().parts.map(({ mayLeave }) => mayLeave)).toEqual([false, false, false])
    his.flow.close()
  })

  it('lets somebody still tell it when others were asked instead', async () => {
    const instead = { ...further, askedBy: asker, teller: paati }
    const waitingFor = [{ threadId: 't3', teller: paati }]
    const unanswered = { ...first, turns: [turn('q1', 'question')] }
    const { flow, seen } = open(
      { seeGathering: gathering([unanswered, instead], { waitingFor }) },
      { ...ARJUN, id: 'raman' },
    )
    await flow.open()
    expect(seen()).toMatchObject({ waitsForMe: null, parts: [{ mayTell: true, isWaiting: false }, { mayTell: false }] })
    flow.close()
  })

  it('has nothing to add to until the circle can hear a story', async () => {
    const unsure = { ...first, turns: [turn('q1', 'question'), turn('s1', 'story', { speakerConfirmed: false })] }
    const { flow, seen, backend } = open({ seeGathering: gathering([unsure]), confirmSpeaker: no('offline') })
    await flow.open()
    expect(seen()).toMatchObject({ mayAddSide: false, parts: [{ mayConfirm: true }] })
    await flow.confirm('s1' as never)
    expect(seen()).toMatchObject({ doing: { is: 'refused', why: 'offline' } })
    backend.answers.confirmSpeaker = yes({})
    backend.answers.seeGathering = gathering([first])
    await flow.confirm('s1' as never)
    expect(seen()).toMatchObject({ mayAddSide: true, parts: [{ mayConfirm: false }], doing: { is: 'nothing' } })
    flow.close()
  })

  it.each([
    ['is checked', { check: { status: 'checking' } }],
    ['is held', { check: { status: 'held' } }],
    ['is disputed', { check: { status: 'disputed' } }],
    ['was kept back because of its child', { isKeptBack: true }],
  ])('nobody else can be asked instead when a question %s', async (_why, kept) => {
    const question = (more: object) => ({ ...further, turns: [turn('q3', 'question', more)] })
    const waitingFor = [{ threadId: 't3', teller: appa }]
    const handing = async (more: object) => {
      const { flow, seen } = open({ seeGathering: gathering([first, question(more)], { waitingFor }) })
      await flow.open()
      flow.close()
      return seen().parts[1]?.mayHandOver
    }
    expect(await handing(kept)).toBe(false)
    expect(await handing({ check: { status: 'fine' } })).toBe(true)
  })

  it('marks only what was heard, in the thread where it was told', async () => {
    const seeNews = list([
      { threadId: 't2', turnId: 's2' },
      { threadId: 't1', turnId: 's1' },
    ])
    const { flow, backend, sound } = open({ seeGathering: gathering([first, side]), seeNews })
    await flow.open()
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.times('markHeard')).toBe(0)
    void flow.play('s2' as never)
    await vi.advanceTimersByTimeAsync(0)
    sound.end()
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.asked.filter(({ name }) => name === 'markHeard').map(({ input }) => input)).toEqual([
      { threadId: 't2', turnId: 's2' },
    ])
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a side becomes a story of its own, and then it is shown there no longer', async () => {
    const { flow, backend, seen } = open({
      seeGathering: gathering([first, side]),
      leaveGathering: yes({ done: true }),
    })
    await flow.open()
    backend.answers.seeGathering = gathering([first], { ledTo: [{ id: 't2' }] })
    await flow.leave('t2' as never)
    expect(seen()).toMatchObject({ parts: [{ thread: { id: 't1' } }], ledTo: [{ id: 't2' }] })
    flow.close()
  })
})

describe('adding a side', () => {
  async function open(answers: object) {
    const backend = scripted({
      ...{ seeProfile: yes(ARJUN), seeLimits: yes({ storySeconds: 300 }), seeConsents: list([]) },
      ...{ seeThread: yes(first), seeCircle: yes({ members }), startUpload: yes({ audioId: 'a', uploadUrl: 'u' }) },
      ...{ addSide: yes({ id: 's', threadId: 't9' }), seeSideHint: yes({ soundsLikeItsOwn: false }), ...answers },
    })
    const flow = createSide({
      ...{ call: backend.call, threadId: 't1' as never, put: () => Promise.resolve(true) },
      ...{ listen: fakeMicrophone().listen, sound: fakeSound },
    })
    await flow.open()
    return { backend, flow }
  }

  it('typed, it goes at once when there is no hint, also when nobody can say', async () => {
    for (const seeSideHint of [yes({ soundsLikeItsOwn: false }), no('offline')]) {
      const { flow, backend } = await open({ seeSideHint })
      flow.write(' It rained. ')
      await flow.send()
      expect(flow.now()).toMatchObject({ show: 'sent', threadId: 't9', isItsOwn: false })
      expect(backend.asked.at(-1)?.input).toEqual({ threadId: 't1', said: { kind: 'text', text: 'It rained.' } })
    }
  })

  it('that sounds like a story of its own waits for what they say, and can become one', async () => {
    const { flow, backend } = await open({ seeSideHint: yes({ soundsLikeItsOwn: true }) })
    flow.write('My first car')
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', soundsLikeItsOwn: true, sending: false })
    expect(backend.times('addSide')).toBe(0)
    flow.write('My first car, a blue one')
    expect(flow.now()).toMatchObject({ soundsLikeItsOwn: false })
    await flow.send()
    backend.answers.leaveGathering = no('offline')
    await flow.sendAsItsOwn()
    expect(flow.now()).toMatchObject({ show: 'sent', isItsOwn: false })
    expect(backend.asked.at(-1)).toMatchObject({ name: 'leaveGathering', input: { threadId: 't9' } })
    expect(backend.times('addSide')).toBe(1)
  })

  it('spoken, it asks about AI first, unless they said it before, and gives no hint', async () => {
    const { flow, backend } = await open({ setConsent: yes({ done: true }), addSide: no('sides_full') })
    await flow.record()
    await vi.advanceTimersByTimeAsync(2000)
    await flow.stop()
    await flow.send()
    expect(backend.times('addSide')).toBe(0)
    flow.allowAi(true)
    await flow.send()
    expect(backend.times('seeSideHint')).toBe(0)
    expect(backend.asked.at(-1)?.input).toEqual({ threadId: 't1', said: { kind: 'audio', audioId: 'a' } })
    expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'sides_full', recorder: { is: 'recorded' } })
    flow.close()
  })

  it('stays on the page, typed and spoken, when its story is no longer there for them', async () => {
    const missing = { seeSideHint: no('not_found'), addSide: no('not_found') }
    const { flow } = await open({ ...missing, seeConsents: list([{ kind: 'ai_processing', granted: true }]) })
    flow.write('It rained.')
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', words: 'It rained.', trouble: 'no_story_yet' })
    await flow.record()
    await vi.advanceTimersByTimeAsync(2000)
    await flow.stop()
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', recorder: { is: 'recorded' }, trouble: 'no_story_yet' })
    flow.close()
  })
})

describe('asking from a gathering', () => {
  const circles = list([
    { id: 'home', name: 'Home', members },
    { id: 'work', name: 'Work', members },
  ])
  async function open(start: object, answers = {}) {
    const asked = yes({
      thread: { ...first, id: 't4', turns: [turn('q', 'question')] },
      linkUrl: 'link',
      expiresAt: null,
    })
    const backend = scripted({
      ...{ seeProfile: yes(ARJUN), seeCircles: circles, seeLimits: yes({ messageSeconds: 60 }) },
      ...{ seeThread: yes(further), ask: asked, handOver: asked, ...answers },
    })
    const flow = createAsk({
      ...{ call: backend.call, put: () => Promise.resolve(true), listen: fakeMicrophone().listen, sound: fakeSound },
      start,
    })
    await flow.open()
    return { flow, backend }
  }

  it('somebody else gets the same question, and never the one who was asked', async () => {
    const { flow, backend } = await open({ insteadOf: 't3' }, { handOver: no('not_waiting') })
    expect(flow.now()).toMatchObject({ people: [{ personId: 'kamala', circleId: 'home' }], instead: { text: 'q3' } })
    await flow.send()
    expect(flow.now()).toMatchObject({ trouble: 'not_waiting' })
    backend.answers.handOver = yes({ thread: { id: 't4', turns: [] }, linkUrl: 'link', expiresAt: null })
    await flow.send()
    expect(backend.asked.at(-1)?.input).toEqual({ threadId: 't3', tellerId: 'kamala', withoutJoining: false })
    expect(flow.now()).toMatchObject({ show: 'sent', threadId: 't4' })
    flow.close()
  })

  it('one more question stays in the circle, and says where it belongs', async () => {
    for (const place of [{ gatheringId: 'g' }, { startedFrom: 't1' }]) {
      const { flow, backend } = await open({ circleId: 'home', personId: 'raman', words: 'And then?', ...place })
      expect(flow.now()).toMatchObject({ people: [{ circleId: 'home' }, { circleId: 'home' }], instead: null })
      await flow.send()
      expect(backend.asked.at(-1)?.input).toMatchObject({ circleId: 'home', tellerId: 'raman', ...place })
      flow.close()
    }
  })
})
