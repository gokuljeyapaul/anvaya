import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChildView, createHandOver } from '../../web/src/flows/child-view'
import { createChildsPhone } from '../../web/src/flows/childs-phone'
import { sceneAt } from '../../web/src/flows/puppets'
import { fakeSound, no, NO_PASSKEYS, scripted, yes } from '../support/flows'

const card = (turnId: string) => ({ turnId, title: `Story ${turnId}`, from: 'Appa' })
const list = (...ids: string[]) => yes({ items: ids.map(card), next: null })
const story = (more: object = {}) => ({
  ...{ ...card('s'), url: 'https://files.test/1', expiresAt: '2026-12-26T10:05:00Z', scenes: [], ...more },
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

function remembers() {
  const kept = new Map<string, string>()
  return {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  }
}

async function opened(answers: object = {}, passkeys = NO_PASSKEYS) {
  const backend = scripted({
    ...{ seeChildView: yes({ name: 'Kuttima' }), seeChildStories: list('s', 't'), seeChildStory: yes(story()) },
    ...{ leaveChildView: yes({ done: true }), startLeavingChildView: yes({ options: { challenge: 'c' } }), ...answers },
  })
  const sound = fakeSound()
  const flow = createChildView({ call: backend.call, sound: () => sound, passkeys })
  await flow.open()
  return { ...backend, flow, sound }
}

describe('the phone in the hand of a child', () => {
  it('shows a shelf, and one story at a time, which begins only when they want it', async () => {
    const { flow, sound } = await opened()
    expect(flow.now()).toMatchObject({ show: 'shelf', name: 'Kuttima', stories: [card('s'), card('t')] })
    await flow.look('s' as never)
    expect(flow.now()).toMatchObject({ show: 'story', story: story(), sound: { is: 'quiet' } })
    void flow.play()
    await vi.advanceTimersByTimeAsync(0)
    expect(sound.src).toBe('https://files.test/1')
    expect(flow.now()).toMatchObject({ sound: { is: 'playing' } })
    flow.back()
    expect(flow.now()).toMatchObject({ show: 'shelf' })
    expect(sound.src).toBe('')
    flow.close()
  })

  it('waits for a story whose sound is being made ready, and opens it by itself', async () => {
    const { flow, answers } = await opened({ seeChildStory: no('still_working') })
    const looking = flow.look('s' as never)
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toMatchObject({ show: 'shelf', failed: false, gettingReady: 's' })
    answers.seeChildStory = yes(story())
    await vi.advanceTimersByTimeAsync(2000)
    await looking
    expect(flow.now()).toMatchObject({ show: 'story', story: story() })
    flow.close()
  })

  it('opens the one they tapped last, and none after the page is closed', async () => {
    const { flow, answers, times } = await opened({ seeChildStory: no('still_working') })
    void flow.look('s' as never)
    await vi.advanceTimersByTimeAsync(1000)
    answers.seeChildStory = yes(story({ turnId: 't' }))
    await flow.look('t' as never)
    expect(flow.now()).toMatchObject({ show: 'story', story: { turnId: 't' } })
    flow.back()
    await vi.advanceTimersByTimeAsync(5000)
    expect(flow.now()).toMatchObject({ show: 'shelf' })
    expect(times('seeChildStory')).toBe(2)
    answers.seeChildStory = no('still_working')
    void flow.look('s' as never)
    await vi.advanceTimersByTimeAsync(0)
    flow.close()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(times('seeChildStory')).toBe(3)
  })

  it('drops a story that isn’t theirs any more, also while it plays', async () => {
    const { flow, answers, sound } = await opened()
    await flow.look('s' as never)
    void flow.play()
    await vi.advanceTimersByTimeAsync(0)
    answers.seeChildStories = list('t')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toMatchObject({ show: 'shelf', stories: [card('t')] })
    expect(sound.src).toBe('')
    flow.close()
  })

  it('keeps what is there without a connection, and finds a new story by itself', async () => {
    const { flow, answers } = await opened()
    answers.seeChildStories = no('offline')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toMatchObject({ show: 'shelf', stories: [card('s'), card('t')] })
    answers.seeChildStories = list('s', 't', 'u')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toMatchObject({ stories: [card('s'), card('t'), card('u')] })
    flow.close()
  })

  it('goes back to the shelf when a story can’t be opened', async () => {
    const { flow, answers } = await opened({ seeChildStory: no('not_found') })
    answers.seeChildStories = list('t')
    await flow.look('s' as never)
    expect(flow.now()).toMatchObject({ show: 'shelf', stories: [card('t')], failed: false })
    answers.seeChildStory = no('offline')
    await flow.look('t' as never)
    expect(flow.now()).toMatchObject({ show: 'shelf', failed: true })
    flow.close()
  })

  it('asks for a new address when the old one is over', async () => {
    const { flow, answers, sound } = await opened()
    await flow.look('s' as never)
    answers.seeChildStory = yes(story({ url: 'https://files.test/2', expiresAt: 'later' }))
    answers.seeChildStories = list('s')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    void flow.play()
    await vi.advanceTimersByTimeAsync(0)
    expect(sound.src).toBe('https://files.test/2')
    flow.close()
  })
})

describe('leaving it', () => {
  it('takes the password of the adult, and a wrong one keeps the child’s view', async () => {
    const { flow, answers, asked } = await opened({ leaveChildView: no('wrong_credentials') })
    await flow.leave()
    expect(flow.now()).toMatchObject({ show: 'leaving', canPasskey: false, trouble: null })
    await flow.withPassword('guess')
    expect(flow.now()).toMatchObject({ show: 'leaving', trouble: 'wrong', isBusy: false })
    answers.leaveChildView = no('too_many_tries')
    await flow.withPassword('guess')
    expect(flow.now()).toMatchObject({ show: 'leaving', trouble: 'too_many_tries' })
    answers.leaveChildView = yes({ done: true })
    await flow.withPassword('murukku-1996')
    expect(asked.at(-1)).toEqual({ name: 'leaveChildView', input: { proof: { password: 'murukku-1996' } } })
    expect(flow.now()).toEqual({ show: 'left' })
  })

  it('goes back to the stories when it was the child who tapped', async () => {
    const { flow, times } = await opened()
    await flow.leave()
    flow.stay()
    expect(flow.now()).toMatchObject({ show: 'shelf' })
    expect(times('leaveChildView')).toBe(0)
    flow.close()
  })

  it('takes a passkey too', async () => {
    const passkey = { id: 'made' }
    const passkeys = { ...NO_PASSKEYS, possible: () => true, use: () => Promise.resolve(passkey as never) }
    const { flow, asked } = await opened({}, passkeys)
    await flow.leave()
    expect(flow.now()).toMatchObject({ canPasskey: true })
    await flow.withPasskey()
    expect(asked.at(-1)?.input).toEqual({ proof: { passkey } })
    expect(flow.now()).toEqual({ show: 'left' })
    const refused = await opened({}, NO_PASSKEYS)
    await refused.flow.leave()
    await refused.flow.withPasskey()
    expect(refused.flow.now()).toMatchObject({ show: 'leaving', trouble: 'no_passkey' })
  })
})

describe('whose hand the phone is in', () => {
  it('shows in any answer, and ends with leaving or when the profile is gone', async () => {
    const backend = scripted({
      ...{ seeProfile: no('child_view_open'), leaveChildView: yes({ done: true }) },
      ...{ openChildView: yes({ name: 'Kuttima' }), seeChildStories: no('sign_in_required') },
    })
    const phone = createChildsPhone(remembers())
    const call = phone.listenIn(backend.call)
    expect(phone.now()).toBe(false)
    await call('seeProfile', {})
    expect(phone.now()).toBe(true)
    await call('leaveChildView', { proof: { password: 'x' } })
    expect(phone.now()).toBe(false)
    await call('openChildView', { childId: 'k' })
    expect(phone.now()).toBe(true)
    await call('seeChildStories', {})
    expect(phone.now()).toBe(false)
  })

  it('is remembered by the phone, for a page that asks nothing, or without a connection', async () => {
    const kept = remembers()
    const backend = scripted({ openChildView: yes({ name: 'Kuttima' }), seeChildView: no('offline') })
    await createChildsPhone(kept).listenIn(backend.call)('openChildView', { childId: 'k' })
    const loadedAnew = createChildsPhone(kept)
    expect(loadedAnew.now()).toBe(true)
    const call = loadedAnew.listenIn(backend.call)
    await call('seeChildView', {})
    expect(loadedAnew.now()).toBe(true)
    backend.answers.seeChildView = no('sign_in_required')
    await call('seeChildView', {})
    expect(createChildsPhone(kept).now()).toBe(false)
  })

  it('works where the phone keeps nothing', async () => {
    const refuses = () => {
      throw new Error('This phone keeps nothing')
    }
    const phone = createChildsPhone({ getItem: refuses, setItem: refuses, removeItem: refuses })
    expect(phone.now()).toBe(false)
    await phone.listenIn(scripted({ seeProfile: no('child_view_open') }).call)('seeProfile', {})
    expect(phone.now()).toBe(true)
  })

  it('needs a way back out before the phone is handed over', async () => {
    const backend = scripted({ openChildView: no('way_in_needed') })
    const flow = createHandOver(backend.call, 'k' as never)
    await flow.give()
    expect(flow.now()).toEqual({ isBusy: false, trouble: 'way_in_needed' })
  })
})

describe('scenes that know their time', () => {
  it('come at that time, and the first one waits on the stage', () => {
    const scenes = [
      { fromWord: 0, toWord: 1, startMs: 800 },
      { fromWord: 2, toWord: 90, startMs: 2000 },
    ]
    expect([0, 1999, 2000, 90_000].map((at) => sceneAt(scenes, at, 90_000))).toEqual([0, 0, 1, 1])
  })
})
