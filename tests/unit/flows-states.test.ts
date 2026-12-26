import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAnswer } from '../../web/src/flows/answer'
import { createAsk } from '../../web/src/flows/ask'
import { captionsOf, lineAt } from '../../web/src/flows/captions'
import { createListen } from '../../web/src/flows/listen'
import { createPage } from '../../web/src/flows/page'
import { takeSecret } from '../../web/src/flows/private-link'
import { createSignIn } from '../../web/src/flows/sign-in'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound, no, scripted, VOICE, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }
const member = (id: string, more: object) => ({ id, name: id, joined: true, role: 'member', callName: null, ...more })
const CIRCLE = {
  id: 'circle',
  name: 'Raman family',
  members: [member('arjun', { role: 'core' }), member('raman', { joined: false, callName: 'Appa' })],
}
const LIMITS = yes({ messageSeconds: 60, storySeconds: 300 })
const sent = () => Promise.resolve(true)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('any page', () => {
  it.each([
    ['offline', 'offline'],
    ['sign_in_required', 'signed_out'],
    ['not_found', 'not_found'],
    ['internal', 'failed'],
  ])('turns %s into %s', async (error, show) => {
    const page = createPage(() => Promise.resolve(no(error) as never))
    expect(page.now()).toEqual({ show: 'loading' })
    await page.open()
    expect(page.now()).toEqual({ show })
  })

  it('keeps what it shows when the line drops later, but not when they are signed out', async () => {
    const backend = scripted({ seeCircles: yes({ items: [], next: null }) })
    const page = createPage(() => backend.call('seeCircles', {}), 1000)
    await page.open()
    backend.answers.seeCircles = no('offline')
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.now()).toMatchObject({ show: 'ready' })
    backend.answers.seeCircles = no('sign_in_required')
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.now()).toEqual({ show: 'signed_out' })
    page.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('signing in', () => {
  it.each([
    ['wrong_credentials', 'wrong'],
    ['invalid_request', 'wrong'],
    ['too_many_tries', 'too_many_tries'],
    ['offline', 'offline'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the form stays', async (error, trouble) => {
    const flow = createSignIn(scripted({ signIn: no(error) }).call)
    await flow.signIn('arjun@example.com', 'wrong')
    expect(flow.now()).toEqual({ show: 'form', sending: false, trouble })
  })
})

describe('asking', () => {
  const people = { seeProfile: yes(ARJUN), seeCircles: yes({ items: [CIRCLE], next: null }), seeLimits: LIMITS }
  const upload = yes({ audioId: 'audio-1', uploadUrl: 'https://files.test/1' })
  const thread = { id: 'thread', turns: [{ kind: 'question' }] }
  const asked = (more = {}) => yes({ thread, linkUrl: 'https://anvaya.test/answer#x', expiresAt: 'soon', ...more })

  async function appaChosen(answers: object) {
    const backend = scripted({ ...people, ...answers })
    const ask = createAsk({ call: backend.call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
    await ask.open()
    const state = ask.now()
    if (state.show !== 'question') throw new Error(`It shows ${state.show}`)
    ask.choose(state.people[0] ?? null)
    return { ask, backend }
  }
  async function recorded(answers: object) {
    const { ask, backend } = await appaChosen(answers)
    await ask.record()
    await vi.advanceTimersByTimeAsync(3000)
    await ask.stop()
    return { ask, backend }
  }

  it('offers everybody but oneself, by the name one calls them', async () => {
    const { ask } = await appaChosen({})
    expect(ask.now()).toMatchObject({ people: [{ personId: 'raman', name: 'Appa', circleName: 'Raman family' }] })
  })

  it('says so when there is nobody to ask yet', async () => {
    const { call } = scripted({ ...people, seeCircles: yes({ items: [], next: null }) })
    const ask = createAsk({ call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
    await ask.open()
    expect(ask.now()).toEqual({ show: 'nobody' })
  })

  it.each([
    ['offline', 'offline'],
    ['sign_in_required', 'signed_out'],
    ['check_needed', 'check_needed'],
    ['too_many_tries', 'too_many_links'],
    ['storage_full', 'links_full'],
    ['said_not_them', 'said_not_them'],
    ['you_blocked_them', 'you_blocked_them'],
    ['too_long_to_share', 'too_long'],
    ['not_found', 'not_found'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the recording stays', async (error, trouble) => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no(error) })
    await ask.send()
    expect(ask.now()).toMatchObject({ trouble, sending: false, recorder: { is: 'recorded', recording: VOICE } })

    backend.answers.ask = asked()
    await ask.send()
    expect(ask.now()).toMatchObject({ show: 'sent', reach: 'link' })
    // What had arrived isn't sent twice.
    expect(backend.times('startUpload')).toBe(1)
    ask.close()
  })

  it('agrees once to the check, and then sends', async () => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no('check_needed'), agree: yes({ done: true }) })
    await ask.send()
    backend.answers.ask = asked()
    await ask.agree()
    expect(ask.now()).toMatchObject({ show: 'sent' })
  })

  it('sends the recording again when it was cleared meanwhile', async () => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no('invalid_request') })
    await ask.send()
    expect(backend.times('startUpload')).toBe(2)
    expect(backend.times('ask')).toBe(2)
    expect(ask.now()).toMatchObject({ trouble: 'failed' })
  })

  it('sends nothing without a question, and one tap sends once', async () => {
    const { ask, backend } = await appaChosen({ ask: asked() })
    await ask.send()
    expect(backend.times('ask')).toBe(0)
    ask.write('What were you afraid of?')
    await Promise.all([ask.send(), ask.send()])
    expect(backend.times('ask')).toBe(1)
  })

  it('says that they have to join, once they have told their first story, and invites them', async () => {
    const link = 'https://anvaya.test/join#y'
    const { ask } = await appaChosen({ ask: asked({ expiresAt: null }), invite: yes({ done: true, linkUrl: link }) })
    ask.write('And then?')
    await ask.send()
    expect(ask.now()).toMatchObject({ reach: 'must_join', invitation: { is: 'none' } })
    await ask.invite()
    expect(ask.now()).toMatchObject({ invitation: { is: 'ready', linkUrl: link } })
  })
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
    ['internal', 'failed'],
  ])('a question that answers %s shows as %s', async (error, show) => {
    const flow = phoneOf({ ...all, seeQuestion: no(error) }).open()
    await flow.open()
    expect(flow.now()).toMatchObject({ show })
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
  const question = { id: 'q', kind: 'question', text: 'Why?', hasAudio: true, author: { personId: 'arjun', name: null } }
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
    return { backend, sound, flow: createListen({ call: backend.call, threadId: 'thread' as never, sound: () => sound }) }
  }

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
    expect(flow.now()).toMatchObject({ mayConfirm: false, trouble: null })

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
