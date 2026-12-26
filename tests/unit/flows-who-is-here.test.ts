import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createInvite } from '../../web/src/flows/invite'
import { createLettersOut } from '../../web/src/flows/letters-out'
import { createMyTag } from '../../web/src/flows/my-tag'
import { createMyVoice } from '../../web/src/flows/my-voice'
import { createOverheard } from '../../web/src/flows/overheard'
import type { Whose } from '../../web/src/flows/overheard'
import { createParentRequests } from '../../web/src/flows/parent-requests'
import { createReports } from '../../web/src/flows/report'
import { createShelf } from '../../web/src/flows/shelf'
import { createWaysIn } from '../../web/src/flows/ways-in'
import { fakeSound, NO_PASSKEYS, no, scripted, yes } from '../support/flows'
import { list, meera, opensPage } from '../support/true-page'

const passes = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** Any page can be the first that somebody opens, from an address they kept. Not each asks for their profile. */
const FIRST: Record<string, (call: Call) => { open: () => Promise<void>; close?: () => void }> = {
  'who they are in a circle': (call) => createMyTag(call, 'home' as never),
  'their letters on the way': createLettersOut,
  'their voice': (call) => createMyVoice({ call, sound: () => fakeSound() } as never),
  'what they reported': createReports,
  'the shelf of a child': (call) => createShelf(call, 'k' as never),
  'who asks to be a parent': createParentRequests,
  'their ways in': (call) => createWaysIn(call, NO_PASSKEYS),
  'an invitation': (call) => createInvite({ call, circleId: 'home' } as never),
}
const ANSWERS = {
  seeMyTag: yes({ me: 'meera', tag: null, suggested: null }),
  ...{ seeChildren: list(), seeCircleChildren: list(), seeLetters: list(), seeReports: list(), seeShelf: list() },
  ...{ seeParentRequests: list(), seeVoice: yes({ circles: [] }) },
  seeWaysIn: yes({ passkeys: [], hasPassword: true, hasRecoveryCode: false, recoveryCodeMadeAt: null }),
}

describe('the first page that somebody opens', () => {
  it.each(Object.entries(FIRST))('gets the live line and finds out who is here: %s', async (_name, make) => {
    const { call, open, backend } = await opensPage({ opens: false, answers: ANSWERS })
    expect(open()).toEqual([])
    const flow = make(call)
    await flow.open()
    await passes(1)
    expect(open()).toHaveLength(1)
    expect(backend.times('seeProfile')).toBe(1)
    flow.close?.()
  })

  it('is covered after a minute without anybody, also when it is who they are in a circle', async () => {
    const { call, page, backend, breaks } = await opensPage({ opens: false, answers: ANSWERS })
    const flow = createMyTag(call, 'home' as never)
    page.join(flow.kept)
    await flow.open()
    await passes(1)
    expect(flow.now().show).toBe('ready')
    const before = { ...backend.answers }
    backend.isOffline(true)
    breaks()
    await passes(65)
    expect(flow.now().show).toBe('offline')
    backend.isOffline(false, before)
    await passes(6)
    expect(flow.now().show).toBe('ready')
    flow.close()
  })
})

describe('asking who is here', () => {
  const listens = (answers: object) => {
    const script = scripted({ seeProfile: meera, ...answers })
    const overheard = createOverheard()
    const heard: Whose[] = []
    overheard.watch((whose) => heard.push(whose))
    return { ...script, heard, call: overheard.listenIn(script.call) }
  }
  const HERE = { who: 'person', id: 'meera', language: 'en-IN', isNew: false }

  it('happens once, however much is asked at a time', async () => {
    const { call, heard, times } = listens({ seeLetters: list(), seeCircles: list() })
    await Promise.all([call('seeLetters', {}), call('seeCircles', {}), call('seeLetters', {})])
    await passes(0)
    await call('seeLetters', {})
    await passes(0)
    expect(times('seeProfile')).toBe(1)
    expect(heard).toEqual([HERE])
  })

  it('isn’t needed when the page asks for it itself, however late that is answered', async () => {
    const { answers, asked } = scripted({ seeProfile: meera, seeCircles: list() })
    const overheard = createOverheard()
    const call = overheard.listenIn((async (name: 'seeProfile' | 'seeCircles') => {
      asked.push({ name, input: {} })
      await new Promise((later) => setTimeout(later, name === 'seeProfile' ? 500 : 10))
      return answers[name]
    }) as never)
    void call('seeCircles', {})
    void call('seeProfile', {})
    await passes(1)
    expect(asked.filter(({ name }) => name === 'seeProfile')).toHaveLength(1)
  })

  it('happens again when it wasn’t answered, and once somebody else may be here', async () => {
    const { call, answers, times } = listens({ seeLetters: list(), signOut: yes({ done: true }) })
    answers.seeProfile = no('offline')
    await call('seeLetters', {})
    await passes(0)
    answers.seeProfile = meera
    await call('seeLetters', {})
    await passes(0)
    expect(times('seeProfile')).toBe(2)
    for (const ends of [
      () => call('signOut', {}),
      async () => {
        answers.seeLetters = no('sign_in_required')
        await call('seeLetters', {})
        answers.seeLetters = list()
      },
      async () => {
        answers.seeLetters = no('child_view_open')
        await call('seeLetters', {})
        answers.seeLetters = list()
      },
    ]) {
      const before = times('seeProfile')
      await ends()
      await passes(0)
      expect(times('seeProfile')).toBe(before)
      await call('seeLetters', {})
      await passes(0)
      expect(times('seeProfile')).toBe(before + 1)
    }
  })

  it('never happens for somebody without an account, behind a link, or in the view of a child', async () => {
    const { call, times } = listens({
      ...{ seeQuestion: yes({ language: 'ta-IN' }), seeChildStories: list(), seeLimits: yes({}) },
      seeLetters: no('sign_in_required'),
    })
    for (const name of ['seeQuestion', 'seeChildStories', 'seeLimits', 'seeLetters'] as const) await call(name, {})
    await passes(0)
    expect(times('seeProfile')).toBe(0)
  })
})
