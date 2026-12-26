import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTell } from '../../web/src/flows/tell'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound, no, scripted, VOICE, yes } from '../support/flows'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** Appa has joined, and tells his story from his own account. */
describe('telling a story from an account', () => {
  const RAMAN = { id: 'raman', name: 'Raman', language: 'ta-IN', joined: true }
  const question = {
    ...{ id: 'q', kind: 'question', text: 'Why?', hasAudio: false, author: { personId: 'arjun', name: 'Arjun' } },
    readAloud: { text: 'ஏன்?', url: 'https://files.test/read', expiresAt: '2026-12-26T10:00:00Z' },
  }
  const story = { id: 's', kind: 'story', author: { personId: 'raman', name: 'Raman' }, understanding: null }
  const threadOf = (...turns: object[]) => threadFor('raman', ...turns)
  const threadFor = (personId: string, ...turns: object[]) =>
    yes({
      ...{ id: 'thread', circleId: 'circle', turns },
      ...{ askedBy: question.author, teller: { personId, name: 'Raman' } },
    })
  const all = {
    ...{ seeProfile: yes(RAMAN), seeThread: threadOf(question), seeCircle: yes({ id: 'circle', members: [] }) },
    ...{ seeLimits: yes({ messageSeconds: 60, storySeconds: 300 }), seeConsents: yes({ items: [], next: null }) },
    startUpload: yes({ audioId: 'audio-1', uploadUrl: 'https://files.test/1' }),
    ...{ setConsent: yes({ done: true }), reply: yes(story), markHeard: yes({ done: true }) },
  }
  const sentTo = (backend: ReturnType<typeof scripted>, name: string) =>
    backend.asked.filter((one) => one.name === name).map(({ input }) => input)

  async function opened(answers: object = {}, drafts = createMemoryDrafts()) {
    const backend = scripted({ ...all, ...answers })
    const sound = fakeSound()
    const flow = createTell({
      ...{ call: backend.call, threadId: 'thread' as never, drafts, put: () => Promise.resolve(true) },
      ...{ listen: fakeMicrophone().listen, sound: () => sound },
    })
    await flow.open()
    return { backend, flow, drafts, sound }
  }
  async function told(answers: object = {}) {
    const all = await opened(answers)
    await all.flow.record()
    await vi.advanceTimersByTimeAsync(3000)
    await all.flow.stop()
    return all
  }

  it('has the long time of a story, and sends it once he has answered about AI', async () => {
    const { backend, flow } = await told()
    expect(flow.now()).toMatchObject({ show: 'question', secondsAllowed: 300, aiAllowed: null, mayAskAi: true })
    await flow.send()
    expect(backend.times('reply')).toBe(0)
    flow.allowAi(false)
    await flow.send()
    expect(sentTo(backend, 'setConsent')).toEqual([{ kind: 'ai_processing', granted: false }])
    expect(sentTo(backend, 'reply')).toEqual([{ threadId: 'thread', said: { kind: 'audio', audioId: 'audio-1' } }])
    expect(flow.now()).toMatchObject({ show: 'sent', check: null })
    // Only now, so the question waits at home until it is answered.
    expect(sentTo(backend, 'markHeard')).toEqual([{ threadId: 'thread', turnId: 's' }])
  })

  it('doesn’t ask about AI again, and never changes what he said before', async () => {
    const seeConsents = yes({ items: [{ kind: 'ai_processing', granted: true }], next: null })
    const { backend, flow } = await told({ seeConsents })
    expect(flow.now()).toMatchObject({ aiAllowed: true, mayAskAi: false })
    flow.allowAi(false)
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'sent' })
    expect(backend.times('setConsent')).toBe(0)
  })

  it('keeps his recording on this phone until it has arrived', async () => {
    const { flow, drafts } = await told({ reply: no('offline') })
    flow.allowAi(true)
    await flow.send()
    expect(flow.now()).toMatchObject({
      show: 'question',
      sending: false,
      trouble: 'offline',
      recorder: { is: 'recorded' },
    })
    flow.close()

    const later = await opened({}, drafts)
    expect(later.flow.now()).toMatchObject({ recorder: { is: 'recorded', recording: { audio: VOICE.audio } } })
    later.flow.allowAi(true)
    await later.flow.send()
    expect(later.flow.now()).toMatchObject({ show: 'sent' })
    expect(drafts.drafts.size).toBe(0)
  })

  it('never shows his recording to somebody else on the same phone', async () => {
    const { drafts } = await told()
    const seeThread = threadFor('kamala', question)
    const { flow } = await opened({ seeProfile: yes({ ...RAMAN, id: 'kamala' }), seeThread }, drafts)
    expect(flow.now()).toMatchObject({ show: 'question', recorder: { is: 'empty' } })
  })

  it('sends a recording again that was cleared meanwhile', async () => {
    const { backend, flow } = await told({ reply: no('invalid_request') })
    flow.allowAi(true)
    await flow.send()
    expect(backend.times('startUpload')).toBe(2)
    expect(flow.now()).toMatchObject({ show: 'question', trouble: 'failed' })
  })

  it.each([
    ['not_found', 'not_open'],
    ['check_needed', 'check_needed'],
    ['still_working', 'being_checked'],
    ['sign_in_required', 'signed_out'],
    ['said_not_them', 'said_not_them'],
  ])('%s shows as %s, and the recording stays', async (error, trouble) => {
    const { flow } = await told({ reply: no(error) })
    flow.allowAi(true)
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'question', trouble, recorder: { is: 'recorded' } })
  })

  it('agrees to the check, and sends it', async () => {
    const { backend, flow } = await told({ reply: no('check_needed'), agree: yes({ agreedAt: 'now' }) })
    flow.allowAi(true)
    await flow.send()
    backend.answers.reply = yes(story)
    await flow.agree()
    expect(flow.now()).toMatchObject({ show: 'sent' })
  })

  it('plays the question, or its reading by AI when it was typed', async () => {
    const { flow, sound } = await opened()
    void flow.playQuestion()
    await vi.waitFor(() => {
      expect(sound.isPlaying).toBe(true)
    })
    expect(flow.now()).toMatchObject({ sound: { is: 'playing', what: 'read_aloud' } })
    expect(sound.src).toBe('https://files.test/read')
  })

  it.each([
    ['somebody else was asked', { seeProfile: yes({ ...RAMAN, id: 'meera' }) }],
    ['it is told already', { seeThread: threadOf(question, story) }],
  ])('has nothing to tell when %s', async (_why, answers) => {
    expect((await opened(answers)).flow.now()).toEqual({ show: 'nothing_to_tell' })
  })
})
