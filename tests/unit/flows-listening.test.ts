import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { captionsOf, lineAt } from '../../web/src/flows/captions'
import { nameIn } from '../../web/src/flows/home'
import { createListen } from '../../web/src/flows/listen'
import { fakeSound, no, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('listening', () => {
  const words = ['one', 'two', 'three'].map((text, i) => ({ text, startMs: i * 500, endMs: (i + 1) * 500 }))
  const understood = (status: string, more = {}) => ({
    status,
    transcript: null,
    translation: [],
    wordsWorthKeeping: [],
    nextQuestion: null,
    ...more,
  })
  const question = {
    id: 'q',
    kind: 'question',
    text: 'Why?',
    hasAudio: true,
    author: { personId: 'arjun', name: null },
  }
  const story = (understanding: unknown, more = {}) => ({
    ...{ id: 's', kind: 'story', text: null, hasAudio: true, speakerConfirmed: true, understanding },
    ...{ author: { personId: 'raman', name: 'Appa' }, ...more },
  })
  const threadOf = (...turns: unknown[]) =>
    yes({ id: 'thread', askedBy: { personId: 'arjun' }, teller: { personId: 'raman', name: 'Appa' }, turns })
  const play = yes({ url: 'https://files.test/story' })

  function listenTo(answers: object) {
    const backend = scripted({ seeProfile: yes(ARJUN), markHeard: yes({ done: true }), play, ...answers })
    const sound = fakeSound()
    return {
      backend,
      sound,
      flow: createListen({ call: backend.call, threadId: 'thread' as never, sound: () => sound }),
    }
  }

  it('knows what they call everybody, and still plays without it', async () => {
    const appa = { id: 'raman', name: 'Raman', callName: 'Appa' }
    const seeCircle = yes({ id: 'circle', members: [appa] })
    const { flow } = listenTo({ seeThread: threadOf(question, story(null)), seeCircle })
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'story', me: 'arjun', members: [appa] })
    const raman = { personId: 'raman', name: 'Raman' } as never
    expect([nameIn([appa] as never, raman), nameIn([], raman)]).toEqual(['Appa', 'Raman'])

    const without = listenTo({ seeThread: threadOf(question, story(null)) })
    await without.flow.open()
    expect(without.flow.now()).toMatchObject({ show: 'story', members: [] })
  })

  it('waits for a story, and shows it when it comes', async () => {
    const { flow, backend } = listenTo({ seeThread: threadOf(question) })
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'no_story_yet' })
    backend.answers.seeThread = threadOf(question, story(null))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(flow.now()).toMatchObject({ show: 'story', words: { is: 'not_allowed' } })
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['waiting', 'failed', 'daily_limit', 'too_long', 'unknown_length'])(
    'plays the original when the words are %s',
    async (status) => {
      const { flow, sound } = listenTo({ seeThread: threadOf(question, story(understood(status))) })
      await flow.open()
      expect(flow.now()).toMatchObject({ words: { is: status } })
      void flow.play('s' as never)
      await vi.advanceTimersByTimeAsync(0)
      expect(sound.isPlaying).toBe(true)
      flow.close()
      expect(sound.isPlaying).toBe(false)
    },
  )

  it('asks again while AI is writing, and then shows the words', async () => {
    const { flow, backend } = listenTo({ seeThread: threadOf(question, story(understood('waiting'))) })
    await flow.open()
    const transcript = { language: 'ta-IN', words }
    backend.answers.seeThread = threadOf(
      question,
      story(understood('ready', { transcript, nextQuestion: 'And then?' })),
    )
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toMatchObject({ words: { is: 'ready', language: 'ta-IN' }, nextQuestion: 'And then?' })
    // From now on it looks only for whether the story is still there, and less often.
    const times = backend.times('seeThread')
    await vi.advanceTimersByTimeAsync(9000)
    expect(backend.times('seeThread')).toBe(times)
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is heard only once it has played to its end', async () => {
    const { flow, backend, sound } = listenTo({ seeThread: threadOf(question, story(null)) })
    await flow.open()
    void flow.play('s' as never)
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.times('markHeard')).toBe(0)
    sound.end()
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.asked.at(-1)).toEqual({ name: 'markHeard', input: { threadId: 'thread', turnId: 's' } })
  })

  it('only whoever asked says that it is really them', async () => {
    const unsure = story(null, { speakerConfirmed: false })
    const { flow, backend } = listenTo({ seeThread: threadOf(question, unsure), confirmSpeaker: no('offline') })
    await flow.open()
    expect(flow.now()).toMatchObject({ mayConfirm: true })
    await flow.confirm()
    expect(flow.now()).toMatchObject({ mayConfirm: true, trouble: 'offline' })
    backend.answers.confirmSpeaker = yes(story(null))
    await flow.confirm()
    expect(flow.now()).toMatchObject({ mayConfirm: false, trouble: null, story: { speakerConfirmed: true } })

    const cousin = listenTo({ seeThread: threadOf(question, unsure), seeProfile: yes({ ...ARJUN, id: 'meera' }) })
    await cousin.flow.open()
    expect(cousin.flow.now()).toMatchObject({ mayConfirm: false })
  })

  it('cuts the words into lines that follow the translation, and leaves no word out', () => {
    const lines = captionsOf({
      transcript: { language: 'ta-IN', words },
      translation: [{ fromWord: 0, toWord: 1, text: 'First two' }],
    })
    expect(lines.map((line) => [line.words.map(({ text }) => text).join(' '), line.translation])).toEqual([
      ['one two', 'First two'],
      ['three', null],
    ])
    expect([lineAt(lines, 0), lineAt(lines, 999), lineAt(lines, 1000), lineAt(lines, 9000)]).toEqual([0, 0, 1, 1])
    expect(lineAt([], 0)).toBe(-1)
  })
})
