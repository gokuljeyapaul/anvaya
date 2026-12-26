import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAnswer } from '../../web/src/flows/answer'
import { PAGE_PARTS } from '../../web/src/flows/page-aloud'
import type { AllPageWords, PageWords } from '../../web/src/flows/page-aloud'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound, scripted, yes } from '../support/flows'

const parts = { open: ['Mm.', 'Hm.'], see: ['Mm.'], talk: ['Aa.'], ask_ai: ['Oo.'], thanks: ['Ee.'] }
const madeUp: PageWords = { checked: '2026-12-26', hear: 'La', byAi: 'Lo', parts }
const ADDRESSES = Object.fromEntries(
  ['ta-IN', 'en-IN'].flatMap((language) =>
    PAGE_PARTS.map((part) => [`${language}.${part}.mp3`, `/made-up/${language}.${part}.mp3`]),
  ),
)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function openedWith(words: AllPageWords, addresses: Record<string, string> = ADDRESSES) {
  const question = { threadId: 't', askedBy: 'Arjun', tellerName: 'Appa', language: 'ta-IN', question: 'Why?' }
  const { call } = scripted({
    seeQuestion: yes({ ...question, readAloudUrl: null, originalUrl: 'https://files.test/q' }),
    seeLimits: yes({ messageSeconds: 60, storySeconds: 300 }),
    startAnswerUpload: yes({ audioId: 'audio-1', uploadUrl: 'https://files.test/1' }),
    answer: yes({ done: true }),
  })
  const sound = fakeSound()
  const flow = createAnswer({
    ...{ call, secret: 'secret-of-the-link', drafts: createMemoryDrafts(), put: () => Promise.resolve(true) },
    ...{ listen: fakeMicrophone().listen, sound: () => sound, pages: { words, addresses } },
  })
  await flow.open()
  return { flow, sound }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

describe('hearing the page behind a private link', () => {
  it('one tap reads what the page says, in his language', async () => {
    const { flow, sound } = await openedWith({ 'ta-IN': madeUp })
    expect(flow.pageToHear('open')).toEqual({ language: 'ta-IN', hear: 'La', byAi: 'Lo' })
    const heard = flow.hearPage('open')
    // Before anything is waited for, or an iPhone doesn't count it as his tap.
    expect(sound).toMatchObject({ isPlaying: true, src: '/made-up/ta-IN.open.mp3' })
    await settle()
    expect(flow.now().sound).toMatchObject({ is: 'playing', what: 'page' })
    sound.end()
    await heard
    expect(flow.now().sound).toEqual({ is: 'quiet' })
    flow.close()
  })

  it.each([
    ['nobody has checked the words', { ...madeUp, checked: null }],
    ['a sentence is missing', { ...madeUp, parts: { ...parts, open: null } }],
    ['the button has no words', { ...madeUp, hear: null }],
    ['nothing says that AI reads it', { ...madeUp, byAi: null }],
  ])('offers nothing when %s, and never English in its place', async (_why, tamil) => {
    const { flow, sound } = await openedWith({ 'ta-IN': tamil, 'en-IN': madeUp })
    expect(flow.pageToHear('open')).toBeNull()
    await flow.hearPage('open')
    expect(sound.src).toBe('')
    flow.close()
  })

  it('offers nothing in a language without words, or without a recording', async () => {
    const other = await openedWith({ 'en-IN': madeUp })
    expect(other.flow.pageToHear('open')).toBeNull()
    const { flow } = await openedWith({ 'ta-IN': madeUp }, { 'ta-IN.talk.mp3': '/made-up/talk' })
    expect([flow.pageToHear('open'), flow.pageToHear('talk')]).toEqual([null, expect.anything()])
  })

  it('stops when he records, and is silent until he has stopped', async () => {
    const { flow, sound } = await openedWith({ 'ta-IN': madeUp })
    void flow.hearPage('talk')
    await settle()
    expect(sound.isPlaying).toBe(true)
    const starting = flow.record()
    expect(sound.isPlaying).toBe(false)
    await starting
    expect(flow.pageToHear('talk')).toBeNull()
    await flow.hearPage('talk')
    expect(sound.isPlaying).toBe(false)
    await vi.advanceTimersByTimeAsync(3000)
    await flow.stop()
    expect(flow.pageToHear('ask_ai')).not.toBeNull()
    flow.close()
  })

  it('stops for the question, and when the page closes', async () => {
    const { flow, sound } = await openedWith({ 'ta-IN': madeUp })
    void flow.hearPage('open')
    await settle()
    void flow.playQuestion()
    await settle()
    expect(sound.src).toBe('https://files.test/q')
    void flow.hearPage('open')
    await settle()
    flow.close()
    expect(sound.isPlaying).toBe(false)
  })

  it('asks for one more tap when the phone wants one', async () => {
    const { flow, sound } = await openedWith({ 'ta-IN': madeUp })
    sound.refuses = 'NotAllowedError'
    await flow.hearPage('open')
    expect(flow.now().sound).toEqual({ is: 'failed', what: 'page', why: 'tap_again' })
    sound.refuses = null
    void flow.hearPage('open')
    await settle()
    expect(flow.now().sound).toMatchObject({ is: 'playing', what: 'page' })
    flow.close()
  })

  it('says thank you aloud as well', async () => {
    const { flow, sound } = await openedWith({ 'ta-IN': madeUp })
    await flow.record()
    await vi.advanceTimersByTimeAsync(3000)
    await flow.stop()
    flow.allowAi(false)
    await flow.send()
    expect(flow.now().show).toBe('sent')
    void flow.hearPage('thanks')
    expect(sound.src).toBe('/made-up/ta-IN.thanks.mp3')
    flow.close()
  })
})
