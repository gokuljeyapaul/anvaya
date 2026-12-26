import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPreview } from '../../web/src/flows/preview'
import { sceneAt } from '../../web/src/flows/puppets'
import { createShelf } from '../../web/src/flows/shelf'
import { fakeSound, no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const KUTTIMA = yes({ id: 'k', name: 'Kuttima', ageBand: '4-6' })
const story = (more: object = {}) => ({
  ...{ turnId: 's', title: 'The tooth tree', from: 'Appa', url: 'https://files.test/1' },
  ...{ expiresAt: '2026-12-26T10:05:00Z', scenes: [], ...more },
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('choosing a story for a child', () => {
  const opened = async (answers: object = {}) => {
    const backend = scripted({
      ...{ seeChild: KUTTIMA, seeShelf: list(), putOnShelf: yes({ done: true }) },
      ...{ previewForChild: yes({ story: story(), mark: 'm1' }), ...answers },
    })
    const sound = fakeSound()
    const flow = createPreview({ call: backend.call, sound: () => sound, childId: 'k' as never, turnId: 's' as never })
    await flow.open()
    return { ...backend, flow, sound }
  }
  const hears = async ({ flow, sound }: Awaited<ReturnType<typeof opened>>) => {
    const played = flow.play()
    await vi.advanceTimersByTimeAsync(0)
    sound.end()
    await played
  }

  it('begins with a title of the parent, and shows exactly what the child gets', async () => {
    const { flow, asked } = await opened()
    expect(flow.now()).toMatchObject({ show: 'title', child: { name: 'Kuttima' }, title: '' })
    await flow.look(' ')
    expect(flow.now()).toMatchObject({ show: 'title', trouble: 'title' })
    await flow.look(' The tooth tree ')
    expect(asked.at(-1)).toEqual({
      name: 'previewForChild',
      input: { childId: 'k', turnId: 's', title: 'The tooth tree' },
    })
    expect(flow.now()).toMatchObject({ show: 'preview', story: story(), heard: false })
  })

  it('goes when the story is taken back meanwhile, and says when it is another one', async () => {
    const { flow, answers, sound } = await opened()
    await flow.look('The tooth tree')
    void flow.play()
    const looks = async (isLess: boolean) => {
      await vi.advanceTimersByTimeAsync(0)
      flow.kept.look(isLess)
      await vi.advanceTimersByTimeAsync(0)
      return flow.now()
    }
    expect(await looks(true)).toMatchObject({ show: 'preview', trouble: null })
    answers.previewForChild = yes({ story: story(), mark: 'm2' })
    expect(await looks(true)).toMatchObject({ show: 'preview', trouble: 'look_again', heard: false })
    answers.previewForChild = no('not_for_children')
    expect(await looks(false)).toMatchObject({ show: 'preview' })
    expect([await looks(true), sound.src]).toEqual([{ show: 'not_found' }, ''])
  })

  it('waits for a sound that is being made ready, and shows it by itself', async () => {
    const { flow, answers } = await opened({ previewForChild: no('still_working') })
    const looking = flow.look('The tooth tree')
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toMatchObject({ show: 'title', isBusy: true, trouble: null, gettingReady: true })
    answers.previewForChild = yes({ story: story(), mark: 'm1' })
    await vi.advanceTimersByTimeAsync(2000)
    await looking
    expect(flow.now()).toMatchObject({ show: 'preview', isBusy: false })
  })

  it('puts it on the shelf only once the parent has heard all of it', async () => {
    const all = await opened()
    const { flow, asked, times } = all
    await flow.look('The tooth tree')
    await flow.put()
    expect(times('putOnShelf')).toBe(0)
    const half = flow.play()
    await vi.advanceTimersByTimeAsync(0)
    flow.quiet()
    await half
    expect(flow.now()).toMatchObject({ heard: false })
    await hears(all)
    expect(flow.now()).toMatchObject({ heard: true })
    await flow.put()
    expect(asked.at(-1)?.input).toEqual({ childId: 'k', turnId: 's', title: 'The tooth tree', mark: 'm1' })
    expect(flow.now()).toMatchObject({ show: 'on_shelf', title: 'The tooth tree' })
  })

  it('has to be heard anew when it has changed meanwhile', async () => {
    const all = await opened({ putOnShelf: no('look_again') })
    const { flow, answers } = all
    await flow.look('The tooth tree')
    await hears(all)
    answers.previewForChild = yes({ story: story({ from: 'Thatha' }), mark: 'm2' })
    await flow.put()
    expect(flow.now()).toMatchObject({
      ...{ show: 'preview', story: { from: 'Thatha' }, heard: false, trouble: 'look_again' },
    })
  })

  it('gets a new address when the old one is over, and is heard anew if something else came', async () => {
    const all = await opened()
    const { flow, answers, times, sound } = all
    await flow.look('The tooth tree')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    answers.previewForChild = yes({ story: story({ url: 'https://files.test/2', expiresAt: 'later' }), mark: 'm1' })
    await hears(all)
    expect([sound.src, times('previewForChild')]).toEqual(['https://files.test/2', 2])
    expect(flow.now()).toMatchObject({ heard: true })
  })

  it.each([
    ['not_for_children', 'not_for_children'],
    ['offline', 'offline'],
  ])('says why it can’t be looked at: %s', async (error, trouble) => {
    const { flow } = await opened({ previewForChild: no(error) })
    await flow.look('The tooth tree')
    expect(flow.now()).toMatchObject({ show: 'title', title: 'The tooth tree', trouble, isBusy: false })
  })

  it('keeps the title that it has on the shelf', async () => {
    const { flow } = await opened({ seeShelf: list({ turnId: 's', title: 'The old one', isOpen: false }) })
    expect(flow.now()).toMatchObject({ show: 'title', title: 'The old one' })
  })
})

describe('the shelf, for the parent', () => {
  it('shows what has to be looked at again, and lets a story go', async () => {
    const backend = scripted({
      seeShelf: list({ turnId: 's', title: 'The tooth tree', isOpen: false }),
      takeOffShelf: yes({ done: true }),
    })
    const flow = createShelf(backend.call, 'k' as never)
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { stories: [{ isOpen: false }], trouble: null } })
    backend.answers.seeShelf = list()
    await flow.takeOff('s' as never)
    expect(backend.asked.find(({ name }) => name === 'takeOffShelf')?.input).toEqual({ childId: 'k', turnId: 's' })
    expect(flow.now()).toMatchObject({ data: { stories: [], isBusy: false } })
    backend.answers.takeOffShelf = no('offline')
    await flow.takeOff('s' as never)
    expect(flow.now()).toMatchObject({ data: { trouble: 'offline' } })
  })
})

describe('the puppets', () => {
  const scenes = [
    { fromWord: 0, toWord: 9 },
    { fromWord: 10, toWord: 19 },
  ] as never[]

  it('follow the voice as well as they can, because nobody says when a word is said', () => {
    expect(sceneAt([], 0, 1000)).toBe(-1)
    expect(sceneAt(scenes, 0, 1000)).toBe(0)
    expect(sceneAt(scenes, 499, 1000)).toBe(0)
    expect(sceneAt(scenes, 500, 1000)).toBe(1)
    expect(sceneAt(scenes, 5000, 1000)).toBe(1)
  })

  it('go by how fast people speak while the length isn’t known', () => {
    expect(sceneAt(scenes, 3000)).toBe(0)
    expect(sceneAt(scenes, 5000)).toBe(1)
  })
})
