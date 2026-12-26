import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINK_LASTS_S } from '../../api/src/integrations/link-times'
import { createChildPhones } from '../../web/src/flows/child-phones'
import { MAY_FINISH_MS } from '../../web/src/flows/child-view'
import { createHandOver } from '../../web/src/flows/hand-over'
import { list, opened } from '../support/child-view'
import { no, scripted, yes } from '../support/flows'

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

const left = (secondsLeft: number, more: object = {}) => yes({ name: 'Kuttima', secondsLeft, ...more })
const NIGHT = { show: 'good_night', name: 'Kuttima' }
const inSeconds = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

/** Ten minutes, of which the server knows, and nothing any more after them. */
async function openedFor(seconds: number, more: object = {}) {
  const view = await opened({ seeChildView: left(seconds), ...more })
  const over = (how: object = {}) => {
    view.answers.seeChildView = left(0, how)
    view.answers.seeChildStories = list()
    view.answers.seeChildStory = no('not_found')
  }
  return { ...view, over }
}

describe('when the time is over', () => {
  it('says good night by itself, and stays so', async () => {
    const { flow, over } = await openedFor(25)
    await inSeconds(24)
    expect(flow.now()).toMatchObject({ show: 'shelf' })
    over()
    await inSeconds(1)
    expect(flow.now()).toEqual(NIGHT)
    await flow.look('s' as never)
    flow.back()
    void flow.play()
    await inSeconds(60)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('never shows how long it still is', async () => {
    const { flow } = await openedFor(25)
    expect(JSON.stringify(flow.now())).not.toMatch(/left|25/i)
    flow.close()
  })

  it('says it at once on a page that was loaded anew', async () => {
    const { flow, over } = await openedFor(25)
    over()
    await flow.open()
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it.each(['2020-01-01', '2036-01-01'])('goes by the server, when the clock of the phone jumps to %s', async (day) => {
    const { flow, over } = await openedFor(25)
    vi.setSystemTime(new Date(day))
    await inSeconds(24)
    expect(flow.now()).toMatchObject({ show: 'shelf' })
    over()
    await inSeconds(1)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('also comes without a connection', async () => {
    const { flow, answers } = await openedFor(25)
    answers.seeChildView = answers.seeChildStories = answers.seeChildStory = no('offline')
    await inSeconds(25)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('comes even when nobody answers any more, at the very moment of a look', async () => {
    const { flow, answers } = await openedFor(20)
    await inSeconds(9)
    answers.seeChildView = answers.seeChildStories = no('offline')
    await inSeconds(11)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('lets a story that plays come to its end, and plays nothing after it', async () => {
    const { flow, sound, over } = await openedFor(25)
    await flow.look('s' as never)
    void flow.play()
    await inSeconds(24)
    over()
    await inSeconds(60)
    expect(flow.now()).toMatchObject({ show: 'story', sound: { is: 'playing' } })
    sound.end()
    expect(flow.now()).toEqual(NIGHT)
    expect(sound.src).toBe('')
    flow.close()
  })

  it('lets it play no longer than a link to it works', async () => {
    expect(MAY_FINISH_MS).toBe(LINK_LASTS_S.toPlay * 1000)
    const { flow, sound, over } = await openedFor(25)
    await flow.look('s' as never)
    void flow.play()
    await inSeconds(24)
    over()
    await inSeconds(1 + MAY_FINISH_MS / 1000 - 1)
    expect(flow.now()).toMatchObject({ show: 'story' })
    await inSeconds(1)
    expect(flow.now()).toEqual(NIGHT)
    expect(sound.isPlaying).toBe(false)
    flow.close()
  })

  it.each(['quiet', 'back'] as const)('is good night as soon as the child stops it: %s', async (stops) => {
    const { flow, over, times } = await openedFor(25)
    await flow.look('s' as never)
    void flow.play()
    await inSeconds(24)
    over()
    await inSeconds(1)
    flow[stops]()
    expect(flow.now()).toEqual(NIGHT)
    expect(times('seeChildStory')).toBe(1)
    flow.close()
  })

  it('doesn’t wait for a story that is open and doesn’t play', async () => {
    const { flow, over } = await openedFor(25)
    await flow.look('s' as never)
    over()
    await inSeconds(25)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('still lets the adult out, and is good night again when it was the child who tapped', async () => {
    const { flow, answers, over } = await openedFor(25)
    over()
    await inSeconds(25)
    await flow.leave()
    expect(flow.now()).toMatchObject({ show: 'leaving' })
    flow.stay()
    expect(flow.now()).toEqual(NIGHT)
    await flow.leave()
    answers.leaveChildView = no('wrong_credentials')
    await flow.withPassword('guess')
    expect(flow.now()).toMatchObject({ show: 'leaving', trouble: 'wrong' })
    answers.leaveChildView = yes({ done: true })
    await flow.withPassword('murukku-1996')
    expect(flow.now()).toEqual({ show: 'left' })
    await inSeconds(60)
    expect(flow.now()).toEqual({ show: 'left' })
  })

  it('comes while somebody tries to leave, without taking away what they type', async () => {
    const { flow, over } = await openedFor(25)
    await flow.leave()
    over()
    await inSeconds(40)
    expect(flow.now()).toMatchObject({ show: 'leaving' })
    flow.stay()
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })
})

describe('when a parent ends it from another phone', () => {
  it('stops at once, also while a story plays', async () => {
    const { flow, sound, over } = await openedFor(600)
    await flow.look('s' as never)
    void flow.play()
    await inSeconds(5)
    over({ endedByParent: true })
    await inSeconds(5)
    expect(flow.now()).toEqual(NIGHT)
    expect(sound.isPlaying).toBe(false)
    flow.close()
  })

  it('works without a time limit, and while a last story comes to its end', async () => {
    const free = await opened()
    free.answers.seeChildView = left(0, { endedByParent: true })
    free.answers.seeChildStories = list()
    await inSeconds(10)
    expect(free.flow.now()).toEqual(NIGHT)
    const { flow, over } = await openedFor(25)
    await flow.look('s' as never)
    void flow.play()
    over()
    await inSeconds(30)
    expect(flow.now()).toMatchObject({ show: 'story' })
    over({ endedByParent: true })
    await inSeconds(10)
    expect(flow.now()).toEqual(NIGHT)
    flow.close()
  })

  it('lets a story that plays go on when nobody can say why the shelf is empty', async () => {
    const { flow, answers } = await openedFor(600)
    await flow.look('s' as never)
    void flow.play()
    answers.seeChildStories = list()
    answers.seeChildView = no('offline')
    await inSeconds(10)
    expect(flow.now()).toMatchObject({ show: 'story', sound: { is: 'playing' } })
    flow.close()
  })

  it('isn’t mistaken for a shelf that is empty', async () => {
    const { flow, answers } = await opened()
    answers.seeChildStories = list()
    await inSeconds(10)
    expect(flow.now()).toMatchObject({ show: 'shelf', stories: [] })
    flow.close()
  })
})

describe('for how long', () => {
  const phones = (lastTimeLimit: string | null, openOn: object[] = []) => yes({ openOn, lastTimeLimit })

  it('begins with their last choice, and nothing the first time', async () => {
    const first = createHandOver(scripted({ seeChildPhones: phones(null) }).call, 'k' as never)
    await first.open()
    expect(first.now()).toMatchObject({ chosen: null })
    const { call, asked } = scripted({ seeChildPhones: phones('20_minutes'), openChildView: yes({ name: 'Kuttima' }) })
    const flow = createHandOver(call, 'k' as never)
    await flow.open()
    expect(flow.now()).toMatchObject({ chosen: '20_minutes' })
    flow.choose('10_minutes')
    await flow.give()
    expect(asked.at(-1)).toEqual({ name: 'openChildView', input: { childId: 'k', timeLimit: '10_minutes' } })
  })

  it('never takes back what they have just chosen', async () => {
    const flow = createHandOver(scripted({ seeChildPhones: phones('no_limit') }).call, 'k' as never)
    const opening = flow.open()
    flow.choose('10_minutes')
    await opening
    expect(flow.now()).toMatchObject({ chosen: '10_minutes' })
  })

  it('can be ended from another phone, which then says so', async () => {
    const until = '2026-12-26T10:10:00.000Z'
    const backend = scripted({ seeChildPhones: phones('10_minutes', [{ until }]), endChildViews: yes({ done: true }) })
    const flow = createChildPhones(backend.call, 'k' as never, 10_000)
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { openOn: [{ until }], trouble: null } })
    backend.answers.endChildViews = no('offline')
    await flow.end()
    expect(flow.now()).toMatchObject({ data: { openOn: [{ until }], isEnded: false, trouble: 'offline' } })
    backend.answers.endChildViews = yes({ done: true })
    backend.answers.seeChildPhones = phones('10_minutes')
    await flow.end()
    expect(flow.now()).toMatchObject({ data: { openOn: [], isEnded: true, trouble: null } })

    // It was handed over again, which this page only sees.
    backend.answers.seeChildPhones = phones('10_minutes', [{ until }])
    await inSeconds(10)
    expect(flow.now()).toMatchObject({ data: { openOn: [{ until }], isEnded: false } })
    flow.close()
  })
})
