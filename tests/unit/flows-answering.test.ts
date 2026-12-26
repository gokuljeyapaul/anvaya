import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAnswer } from '../../web/src/flows/answer'
import { takeSecret } from '../../web/src/flows/private-link'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound, no, scripted, VOICE, yes } from '../support/flows'

const LIMITS = yes({ messageSeconds: 60, storySeconds: 300 })
const sent = () => Promise.resolve(true)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('answering', () => {
  const question = { threadId: 'thread', askedBy: 'Arjun', tellerName: 'Appa', language: 'ta-IN', question: 'Why?' }
  const seen = yes({ ...question, readAloudUrl: null, originalUrl: 'https://files.test/q' })
  const upload = yes({ audioId: 'audio-1', uploadUrl: 'https://files.test/1' })
  const all = { seeQuestion: seen, seeLimits: LIMITS, startAnswerUpload: upload, answer: yes({ done: true }) }

  function phoneOf(answers: object, drafts = createMemoryDrafts()) {
    const backend = scripted(answers)
    const open = () =>
      createAnswer({
        call: backend.call,
        secret: 'secret-of-the-link',
        drafts,
        put: sent,
        listen: fakeMicrophone().listen,
        sound: fakeSound,
      })
    return { backend, drafts, open }
  }
  async function told(flow: ReturnType<typeof createAnswer>) {
    await flow.open()
    await flow.record()
    await vi.advanceTimersByTimeAsync(3000)
    await flow.stop()
  }

  it.each([
    ['offline', 'offline'],
    ['link_unusable', 'link_unusable'],
    ['sign_in_required', 'link_unusable'],
    ['still_working', 'being_checked'],
    ['internal', 'failed'],
  ])('a question that answers %s shows as %s', async (error, show) => {
    const flow = phoneOf({ ...all, seeQuestion: no(error) }).open()
    await flow.open()
    expect(flow.now()).toMatchObject({ show })
  })

  it('looks again by itself while the question is being looked at, and says nothing else meanwhile', async () => {
    const { backend, open } = phoneOf({ ...all, seeQuestion: no('still_working') })
    const flow = open()
    await flow.open()
    const seen = vi.fn()
    flow.watch(() => {
      seen(flow.now().show)
    })
    await vi.advanceTimersByTimeAsync(25_000)
    expect(flow.now()).toMatchObject({ show: 'being_checked' })
    backend.answers.seeQuestion = no('offline')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toMatchObject({ show: 'being_checked' })
    expect(seen).not.toHaveBeenCalledWith('loading')
    backend.answers.seeQuestion = all.seeQuestion
    await vi.advanceTimersByTimeAsync(10_000)
    expect(flow.now()).toMatchObject({ show: 'question' })
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('no longer looks for it once the page is closed', async () => {
    const { backend, open } = phoneOf({ ...all, seeQuestion: no('still_working') })
    const flow = open()
    await flow.open()
    flow.close()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(backend.times('seeQuestion')).toBe(1)
  })

  it('promises no sound for a typed question that nobody reads aloud, and plays it once somebody does', async () => {
    const typed = { ...question, readAloudUrl: null, originalUrl: null }
    const { backend, open } = phoneOf({ ...all, seeQuestion: yes(typed) })
    const flow = open()
    await flow.open()
    await flow.playQuestion()
    expect(flow.now().sound).toEqual({ is: 'quiet' })
    backend.answers.seeQuestion = yes({ ...typed, readAloudUrl: 'https://files.test/read' })
    void flow.playQuestion()
    await vi.advanceTimersByTimeAsync(0)
    expect(flow.now().sound).toMatchObject({ is: 'playing', what: 'read_aloud' })
    flow.close()
  })

  it('sends nothing before he has said yes or no to AI', async () => {
    const { backend, open } = phoneOf(all)
    const flow = open()
    await told(flow)
    expect(flow.now()).toMatchObject({ show: 'question', aiAllowed: null })
    await flow.send()
    expect(backend.times('answer')).toBe(0)
    flow.allowAi(false)
    await flow.send()
    expect(backend.asked.at(-1)).toEqual({ name: 'answer', input: { audioId: 'audio-1', aiAllowed: false } })
    expect(flow.now()).toMatchObject({ show: 'sent', mine: VOICE })
  })

  it('keeps what he recorded when the page closes before he sent it', async () => {
    const { drafts, open } = phoneOf(all)
    const first = open()
    await told(first)
    first.close()
    const again = open()
    await again.open()
    expect(again.now()).toMatchObject({ show: 'question', recorder: { is: 'recorded', recording: VOICE } })
    again.allowAi(true)
    await again.send()
    expect(drafts.drafts.size).toBe(0)
  })

  it('sends one answer, however often the page is opened or he taps', async () => {
    const { backend, open } = phoneOf({ ...all, startAnswerUpload: no('offline') })
    const first = open()
    await told(first)
    first.allowAi(true)
    await first.send()
    first.close()
    backend.answers.startAnswerUpload = upload
    const again = open()
    // React opens, closes and opens again while building.
    const opened = again.open()
    again.close()
    await Promise.all([opened, again.open(), again.sendNow()])
    expect(again.now()).toMatchObject({ show: 'sent' })
    expect(backend.times('answer')).toBe(1)
  })

  it('goes on trying by itself without a line, also after the page was closed', async () => {
    const { backend, open } = phoneOf({ ...all, startAnswerUpload: no('offline') })
    const first = open()
    await told(first)
    first.allowAi(true)
    await first.send()
    expect(first.now()).toMatchObject({ show: 'kept', mine: VOICE })
    first.close()

    const again = open()
    backend.answers.seeQuestion = no('offline')
    await again.open()
    expect(again.now()).toMatchObject({ show: 'kept', mine: VOICE })
    backend.answers.startAnswerUpload = upload
    await vi.advanceTimersByTimeAsync(20_000)
    expect(again.now()).toMatchObject({ show: 'sent' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['startAnswerUpload', 'answer'])(
    'keeps his story, and sends it by itself, when the question is just being looked at again (%s)',
    async (request) => {
      const { backend, open } = phoneOf({ ...all, [request]: no('still_working') })
      const flow = open()
      await told(flow)
      flow.allowAi(true)
      await flow.send()
      expect(flow.now()).toMatchObject({ show: 'kept', mine: VOICE })
      Object.assign(backend.answers, all)
      await vi.advanceTimersByTimeAsync(20_000)
      expect(flow.now()).toMatchObject({ show: 'sent' })
    },
  )

  it('still plays him his own recording when the link was cancelled meanwhile', async () => {
    const { open } = phoneOf({ ...all, startAnswerUpload: no('link_unusable') })
    const flow = open()
    await told(flow)
    flow.allowAi(false)
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'refused', mine: VOICE })
    void flow.playMine()
    await vi.advanceTimersByTimeAsync(0)
    expect(flow.now().sound).toMatchObject({ is: 'playing', what: 'mine' })
    flow.close()
  })

  it('records in memory when the phone keeps nothing', async () => {
    const refuses = () => Promise.reject(new Error('Private window'))
    const { backend } = phoneOf(all)
    const drafts = { save: refuses, load: refuses, remove: refuses }
    const flow = createAnswer({
      call: backend.call,
      secret: 'x',
      drafts,
      put: sent,
      listen: fakeMicrophone().listen,
      sound: fakeSound,
    })
    await told(flow)
    flow.allowAi(false)
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'sent' })
  })

  it('takes the secret out of the address, and still has it after a reload', () => {
    const page = { location: { hash: '#abc', pathname: '/answer' }, history: { state: null as unknown } }
    const history = {
      get state() {
        return page.history.state
      },
      replaceState: (state: unknown, _title: string, path: string) => {
        page.history.state = state
        page.location.hash = path.includes('#') ? path : ''
      },
    }
    expect(takeSecret({ location: page.location, history })).toBe('abc')
    expect(page.location.hash).toBe('')
    expect(takeSecret({ location: page.location, history })).toBe('abc')
    page.history.state = null
    expect(takeSecret({ location: page.location, history })).toBeNull()
  })
})
