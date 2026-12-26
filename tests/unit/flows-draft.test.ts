import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThing } from '../../web/src/flows/thing'
import { no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const who = (id: string) => yes({ id, name: id, language: 'en-IN', joined: true })
const POST = {
  ...{ id: 'p', author: { personId: 'arjun' }, text: 'Murukku for five', happened: null, media: [], circles: [] },
  forChild: { childId: 'kuttima', name: 'Kuttima' },
}
const MAY = { year: 1974, month: 5 }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('changing something one has shared', () => {
  async function opened(answers: object = {}) {
    const backend = scripted({
      ...{ seeProfile: who('arjun'), seeCircles: list(), seePost: yes(POST), markSeen: yes({ done: true }) },
      ...{ changePost: yes(POST), ...answers },
    })
    const flow = createThing(backend.call, { kind: 'post', id: 'p' as never }, 10_000)
    await flow.open()
    const draft = () => {
      const now = flow.now()
      return now.show === 'ready' ? now.data.draft : now.show
    }
    const sent = () => backend.asked.findLast(({ name }) => name === 'changePost')?.input
    return { backend, flow, draft, sent }
  }

  it('begins with what is there, and sends only what they meant to change', async () => {
    const { flow, draft, sent } = await opened()
    expect(draft()).toBeNull()
    flow.beginChange()
    expect(draft()).toEqual({ text: 'Murukku for five', happened: null, forChildId: 'kuttima' })
    flow.write({ text: ' Murukku for six ', happened: MAY })
    expect(await flow.saveChange()).toBe(true)
    // For whom it is stays as it was, so it isn't said again.
    expect(sent()).toEqual({ postId: 'p', text: 'Murukku for six', happened: MAY })
    expect(draft()).toBeNull()
  })

  it('says that it is for nobody any more, and takes away all words', async () => {
    const { flow, sent } = await opened()
    flow.beginChange()
    flow.write({ text: '  ', forChildId: null })
    await flow.saveChange()
    expect(sent()).toEqual({ postId: 'p', text: null, happened: null, forChildId: null })
  })

  it('keeps what they typed when it was refused, and forgets it when they say so', async () => {
    const { flow, draft } = await opened({ changePost: no('offline') })
    flow.beginChange()
    flow.write({ text: 'Murukku for six' })
    expect(await flow.saveChange()).toBe(false)
    expect(draft()).toMatchObject({ text: 'Murukku for six' })
    flow.forgetChange()
    expect(draft()).toBeNull()
  })

  it('keeps it while nobody can be reached, and when something else changes meanwhile', async () => {
    const { backend, flow, draft } = await opened()
    flow.beginChange()
    flow.write({ text: 'Murukku for six' })
    backend.answers.seePost = no('offline')
    flow.kept.look(true)
    flow.kept.cover()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(draft()).toMatchObject({ text: 'Murukku for six' })
    backend.answers.seePost = yes({ ...POST, happened: MAY })
    flow.kept.uncover()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(draft()).toEqual({ text: 'Murukku for six', happened: null, forChildId: 'kuttima' })
  })

  it('is there again after signing in anew, and only for whoever typed it', async () => {
    const { backend, flow, draft } = await opened()
    flow.beginChange()
    flow.write({ text: 'Murukku for six' })
    backend.answers.seeProfile = no('sign_in_required')
    await flow.open()
    expect(draft()).toBe('signed_out')
    // Meera takes the phone. She may see the post, and not what he was typing.
    backend.answers.seeProfile = who('meera')
    await flow.open()
    expect(draft()).toBeNull()
    expect(await flow.saveChange()).toBe(false)
    expect(backend.times('changePost')).toBe(0)
    backend.answers.seeProfile = who('arjun')
    await flow.open()
    expect(draft()).toMatchObject({ text: 'Murukku for six' })
  })

  it('keeps what they type while the change is on its way, and sends it with the next one', async () => {
    const { backend, flow, draft, sent } = await opened()
    let arrives: (answer: unknown) => void = () => undefined
    backend.answers.changePost = new Promise((resolve) => (arrives = resolve))
    flow.beginChange()
    flow.write({ text: 'Murukku for six', forChildId: null })
    const saving = flow.saveChange()
    flow.write({ text: 'Murukku for seven' })
    arrives(yes(POST))
    expect(await saving).toBe(true)
    expect(draft()).toEqual({ text: 'Murukku for seven', happened: null, forChildId: null })
    backend.answers.changePost = yes(POST)
    await flow.saveChange()
    // That it is for nobody has arrived already.
    expect(sent()).toEqual({ postId: 'p', text: 'Murukku for seven', happened: null })
    expect(draft()).toBeNull()
  })

  it('is only for a post of their own', async () => {
    const { flow, draft } = await opened({ seeProfile: who('meera') })
    flow.beginChange()
    expect(draft()).toBeNull()
  })
})
