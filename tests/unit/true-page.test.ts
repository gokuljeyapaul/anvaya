import { LINE_CLOSED } from '@anvaya/shared'
import type { Changes } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGathering } from '../../web/src/flows/gathering'
import { createListen } from '../../web/src/flows/listen'
import { createSounds } from '../../web/src/flows/sounds'
import { createThing } from '../../web/src/flows/thing'
import { fakeSound, no, yes } from '../support/flows'
import { aThing, list, meera, opensPage, says } from '../support/true-page'

const passes = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)
const GONE = says({ gone: [{ kind: 'post', id: 'p' }] as unknown as Changes['gone'] })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('one line for a whole page', () => {
  it('opens after signing in, once for all that is open', async () => {
    const { page, call, open, lines, backend } = await opensPage()
    const other = createThing(call, { kind: 'post', id: 'q' as never }, 10_000)
    page.join(other.kept)
    await other.open()
    await passes(1)
    expect([lines.length, open().length]).toEqual([1, 1])
    const first = (name: string) => backend.asked.findIndex((one) => one.name === name)
    expect(first('seeChanges')).toBeGreaterThan(first('seeProfile'))
  })

  it('takes away what is gone when it rings, long before anything asks by itself', async () => {
    const { backend, thing, rings } = await opensPage()
    expect(thing.now().show).toBe('ready')
    backend.answers.seeChanges = GONE
    backend.answers.seePost = no('not_found')
    await rings()
    expect(thing.now()).toEqual({ show: 'gone' })
  })

  it('asks for nothing else when nothing has changed, and once for all that has', async () => {
    const { backend, rings } = await opensPage()
    const before = backend.times('seePost')
    await rings()
    expect(backend.times('seePost')).toBe(before)
    backend.answers.seeChanges = says({ hasNew: true, gone: [{ kind: 'post', id: 'x' }] as unknown as Changes['gone'] })
    await rings()
    expect(backend.times('seePost')).toBe(before + 1)
  })

  it('lets flows ask by themselves less often while there is a line, and as before without one', async () => {
    const often = async (hasLine: boolean) => {
      const { backend, page } = await opensPage({ hasLine })
      const before = backend.times('seePost')
      await passes(62)
      page.inFront(false)
      return backend.times('seePost') - before
    }
    expect([await often(true), await often(false)]).toEqual([1, 6])
  })

  it('asks as before on a phone that can’t open any line', async () => {
    const { backend, page } = await opensPage({ hasLine: 'never' })
    const before = [backend.times('seePost'), backend.times('seeChanges')] as const
    await passes(30)
    expect(backend.times('seePost') - before[0]).toBe(3)
    expect(backend.times('seeChanges') - before[1]).toBeGreaterThanOrEqual(5)
    page.inFront(false)
  })

  it('asks often again as soon as the line breaks', async () => {
    const { backend, breaks } = await opensPage()
    const before = backend.times('seePost')
    // No other line comes about.
    backend.answers.seeChanges = says({ live: false })
    breaks()
    await passes(25)
    expect(backend.times('seePost') - before).toBeGreaterThanOrEqual(2)
  })

  it.each([
    ['arjun', 'offline'],
    ['meera', 'ready'],
  ])('keeps something by %s that may be gone when nobody is reached: %s', async (by, left) => {
    const { backend, thing, rings } = await opensPage({ answers: { seePost: aThing(by) } })
    backend.answers.seeChanges = GONE
    backend.answers.seePost = no('offline')
    await rings()
    expect(thing.now().show).toBe(left)
  })

  it('covers what others shared after a minute without anybody, and shows it with the first answer', async () => {
    const { backend, thing, breaks } = await opensPage()
    const before = { ...backend.answers }
    backend.isOffline(true)
    breaks()
    await passes(50)
    expect(thing.now().show).toBe('ready')
    await passes(15)
    expect(thing.now().show).toBe('offline')
    backend.isOffline(false, before)
    await passes(6)
    expect(thing.now().show).toBe('ready')
  })
})

describe('the line ends', () => {
  it('while nobody can see the page, and it asks at once when they are back', async () => {
    const { page, open, backend, lines } = await opensPage()
    page.inFront(false)
    expect(open()).toEqual([])
    const before = backend.times('seeChanges')
    await passes(30)
    expect(backend.times('seeChanges')).toBe(before)
    page.inFront(true)
    await passes(0)
    expect(backend.times('seeChanges')).toBeGreaterThan(before)
    expect([open().length, lines.length]).toEqual([1, 2])
  })

  it('when they sign out, and nothing of others stays', async () => {
    const { call, backend, open, thing } = await opensPage()
    for (const name of ['seeProfile', 'seePost', 'seeCircles'] as const) backend.answers[name] = no('sign_in_required')
    await call('signOut', {})
    await passes(0)
    expect(open()).toEqual([])
    expect(thing.now()).toEqual({ show: 'signed_out' })
    const before = backend.times('seeChanges')
    await passes(120)
    expect(backend.times('seeChanges')).toBe(before)
  })

  it('when they were signed out somewhere else', async () => {
    const { backend, open, lines, thing, breaks } = await opensPage()
    for (const name of ['seeChanges', 'seeProfile', 'seePost', 'seeCircles'] as const)
      backend.answers[name] = no('sign_in_required')
    breaks(LINE_CLOSED.signedOut)
    await passes(5)
    expect([open(), lines.length, thing.now()]).toEqual([[], 1, { show: 'signed_out' }])
  })

  it('when a child holds the phone', async () => {
    const { call, backend, open } = await opensPage({ answers: { openChildView: yes({ name: 'Diya' }) } })
    backend.answers.seeChanges = no('child_view_open')
    await call('openChildView', { childId: 'c' })
    await passes(60)
    expect(open()).toEqual([])
  })

  it('when it is somebody else now, who gets one of their own', async () => {
    const { call, backend, open, lines } = await opensPage()
    backend.answers.seeProfile = yes({ id: 'appa', name: 'Raman', language: 'ta-IN', joined: true })
    await call('seeProfile', {})
    await passes(1)
    expect([lines.length, open().length, lines[0]?.isOpen]).toEqual([2, 1, false])
    // What the one before had seen last says nothing about them.
    const asked = backend.asked.filter(({ name }) => name === 'seeChanges').map(({ input }) => input as object)
    expect(asked.filter((input) => Object.keys(input).length === 0)).toHaveLength(2)
  })
})

describe('what plays', () => {
  const story = {
    ...{ id: 's', kind: 'story', hasAudio: true, text: null, understanding: null, speakerConfirmed: true },
    author: { personId: 'raman' },
  }
  const thread = {
    ...{ id: 't', circleId: 'home', askedBy: { personId: 'arjun' }, teller: { personId: 'raman' } },
    turns: [story],
  }
  const answers = {
    ...{ seeProfile: meera, seeNews: list(), seeThread: yes(thread), markHeard: yes({ done: true }) },
    play: yes({ url: 'https://files.test/s' }),
    seeGathering: yes({ id: 'g', circleId: 'home', threads: [thread], waitingFor: [] }),
  }

  it.each(['listen', 'gathering'])('may end when nobody is reached, but not when it is gone: %s', async (on) => {
    const { call, backend } = await opensPage({ answers })
    const sound = fakeSound()
    const needs = { call, threadId: 't' as never, sound: () => sound }
    const flow = on === 'listen' ? createListen(needs) : createGathering(needs)
    const before = { ...backend.answers }
    await flow.open()
    void flow.play('s' as never)
    await passes(0)
    backend.isOffline(true)
    flow.kept.cover()
    await passes(0)
    expect([flow.now().show, sound.src]).toEqual(['offline', 'https://files.test/s'])
    backend.isOffline(false, before)
    flow.kept.uncover()
    await passes(0)
    expect(['story', 'ready']).toContain(flow.now().show)
    backend.isOffline(true)
    flow.kept.look(true)
    await passes(0)
    expect([flow.now().show, sound.src]).toEqual(['offline', ''])
    flow.close()
  })

  it('stops when its file is gone, and not for anything else', async () => {
    const { call, backend } = await opensPage({
      answers: { seeMedia: yes({ url: 'https://files.test/m', status: 'ready' }) },
    })
    const sound = fakeSound()
    const sounds = createSounds(call, () => sound)
    const looks = async (isLess: boolean) => {
      sounds.kept.look(isLess)
      await passes(0)
      return sounds.now().is
    }
    void sounds.play('m' as never)
    await passes(0)
    expect(await looks(true)).toBe('playing')
    backend.answers.seeMedia = no('not_found')
    expect(await looks(false)).toBe('playing')
    expect(await looks(true)).toBe('quiet')
    expect(sound.src).toBe('')
  })
})
