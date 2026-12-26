import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAnswer } from '../../web/src/flows/answer'
import { createAsk } from '../../web/src/flows/ask'
import { loadHome } from '../../web/src/flows/home'
import { createListen } from '../../web/src/flows/listen'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound } from '../support/flows'
import { appaTellsAStory, arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Two quick taps are no recording, so a test has to talk for a moment. */
const talk = () => new Promise((resolve) => setTimeout(resolve, 1100))

describe('the flows, with the real backend', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('Arjun asks, Appa answers from the link, and Arjun listens', async () => {
    const { arjun } = await arjunStartsACircle(world)
    const ask = createAsk({ call: arjun, put: world.put, listen: fakeMicrophone().listen, sound: fakeSound })
    await ask.open()
    const choosing = ask.now()
    if (choosing.show !== 'question') throw new Error(`Asking shows ${choosing.show}`)
    ask.choose(choosing.people.find(({ name }) => name === 'Appa') ?? null)
    await ask.record()
    await talk()
    await ask.stop()
    await ask.send()
    const sent = ask.now()
    if (sent.show !== 'sent') throw new Error(`After sending, it shows ${JSON.stringify(sent)}`)
    expect(sent.reach).toBe('link')
    ask.close()

    const answer = createAnswer({
      call: world.browser(sent.linkUrl),
      secret: new URL(sent.linkUrl).hash,
      drafts: createMemoryDrafts(),
      put: world.put,
      listen: fakeMicrophone().listen,
      sound: fakeSound,
    })
    await answer.open()
    expect(answer.now()).toMatchObject({ show: 'question', question: { askedBy: 'Arjun', tellerName: 'Appa' } })
    await answer.record()
    await talk()
    await answer.stop()
    answer.allowAi(true)
    await answer.send()
    expect(answer.now()).toMatchObject({ show: 'sent' })
    answer.close()

    await vi.waitFor(async () => {
      await world.settle()
      expect(must(await loadHome(arjun)).news).toHaveLength(1)
    }, 10_000)
    const [news] = must(await loadHome(arjun)).news
    if (!news) throw new Error('checked above')
    const sound = fakeSound()
    const listen = createListen({ call: arjun, threadId: news.threadId, sound: () => sound })
    await listen.open()
    expect(listen.now()).toMatchObject({ show: 'story', mayConfirm: true })
    const heard = listen.play(news.turnId)
    await vi.waitFor(() => {
      expect(sound.isPlaying).toBe(true)
    })
    sound.end()
    await heard
    await listen.confirm()
    expect(listen.now()).toMatchObject({ mayConfirm: false, trouble: null })
    listen.close()
    expect(must(await loadHome(arjun)).news).toEqual([])
  }, 30_000)

  it('Arjun taps a story that is still being cleaned: he sees that it is being made ready, and it plays by itself', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    world.files.beforeWriting = () => held
    const { arjun, thread } = await appaTellsAStory(world)
    const sound = fakeSound()
    const listen = createListen({ call: arjun, threadId: thread.id, sound: () => sound })
    await listen.open()
    const story = listen.now()
    if (story.show !== 'story') throw new Error(`It shows ${story.show}`)
    void listen.play(story.story.id)
    await vi.waitFor(() => {
      expect(listen.now()).toMatchObject({ sound: { is: 'loading', gettingReady: true } })
    })
    letGo()
    await vi.waitFor(() => {
      expect(sound.isPlaying).toBe(true)
    }, 10_000)
    listen.close()
    await world.settle()
  }, 30_000)
})
