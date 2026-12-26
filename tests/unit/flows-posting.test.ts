import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadHome } from '../../web/src/flows/home'
import { createPosting } from '../../web/src/flows/posting'
import { createThing } from '../../web/src/flows/thing'
import { fakeMicrophone, fakeSound, no, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN' }
const members = [
  { id: 'arjun', name: 'Arjun' },
  { id: 'kavya', name: 'Kavya' },
]
const HOME = { id: 'home', name: 'Home', members }
const COUSINS = { id: 'cousins', name: 'Cousins', members }
const list = (items: unknown[]) => yes({ items, next: null })
const picture = () => new File(['a picture'], 'mango.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

async function posting(answers: object = {}, start: object = { circleId: 'home' }) {
  let uploads = 0
  const backend = scripted({
    ...{ seeProfile: yes(ARJUN), seeCircles: list([HOME, COUSINS]), seeConsents: list([]) },
    ...{ seeLimits: yes({ messageSeconds: 60, storySeconds: 300 }), finishMedia: yes({ status: 'ready' }) },
    ...{ createPost: yes({ id: 'p1' }), seePost: yes({ id: 'p1' }), ...answers },
  })
  const put = vi.fn(() => Promise.resolve(true))
  const call: typeof backend.call = (name, input) => {
    if (name === 'startMedia' && !('startMedia' in backend.answers)) {
      backend.asked.push({ name, input })
      return Promise.resolve(yes({ mediaId: `m${String((uploads += 1))}`, uploadUrl: 'https://files.test' }) as never)
    }
    return backend.call(name, input)
  }
  const flow = createPosting({ call, put, listen: fakeMicrophone().listen, sound: fakeSound, start })
  await flow.open()
  const now = () => {
    const state = flow.now()
    if (state.show !== 'writing') throw new Error(`It shows ${state.show}`)
    return state
  }
  const inputs = (name: string) => backend.asked.filter((one) => one.name === name).map(({ input }) => input)
  return { flow, backend, put, now, inputs }
}

describe('posting', () => {
  it('goes to the circle they came from, and to as many more as they choose', async () => {
    const { flow, now, inputs } = await posting()
    expect(now().chosen).toEqual(['home'])
    flow.write(' The crows know. ')
    flow.choose('cousins' as never)
    flow.happenedIn({ year: 1974, month: 6 })
    await flow.send()
    const written = { text: 'The crows know.', mediaIds: [], happened: { year: 1974, month: 6 } }
    const sendId = expect.any(String) as string
    expect(inputs('createPost')).toEqual([{ ...written, circleIds: ['home', 'cousins'], sendId }])
    expect(flow.now()).toMatchObject({ show: 'shared', things: [{ kind: 'post', id: 'p1', check: null }] })
  })

  it('has nothing to send without words or files, or without a circle', async () => {
    const { flow, now, inputs } = await posting({}, {})
    expect(now().chosen).toEqual([])
    flow.write('Words')
    await flow.send()
    flow.choose('home' as never)
    flow.write('  ')
    await flow.send()
    expect(inputs('createPost')).toEqual([])
  })

  it('sends a voice and pictures once, also when the post itself has to be tried again', async () => {
    const { flow, backend, now, inputs, put } = await posting({ createPost: no('offline') })
    await flow.record()
    await vi.advanceTimersByTimeAsync(2000)
    await flow.stop()
    flow.add([picture(), new File(['?'], 'page.pdf', { type: 'application/pdf' })], 'picture')
    // What we can't show is never sent.
    expect(now()).toMatchObject({ files: [{ kind: 'picture' }], trouble: 'file_refused' })
    await flow.send()
    expect(now()).toMatchObject({ sending: false, trouble: 'offline' })
    backend.answers.createPost = yes({ id: 'p1', check: { status: 'checking', about: null, help: false } })
    backend.answers.seePost = yes({ id: 'p1' })
    await flow.send()
    expect(put).toHaveBeenCalledTimes(2)
    expect(inputs('createPost').at(-1)).toMatchObject({ text: null, mediaIds: ['m1', 'm2'] })
    expect(flow.now()).toMatchObject({ things: [{ check: { status: 'checking' } }] })
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toMatchObject({ things: [{ check: null }] })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('by slow post or on a day it is a letter to each circle, and one that went isn’t sent twice', async () => {
    const letter = (id: string) => yes({ id, deliveries: [{ status: 'on_its_way', landsOn: '2026-12-29' }] })
    const { flow, backend, now, inputs } = await posting({ sendLetter: letter('l1') })
    flow.write('Come home for Pongal')
    flow.choose('cousins' as never)
    flow.when({ is: 'day', day: '2026-12-20' })
    await flow.send()
    expect([now().trouble, inputs('sendLetter')]).toEqual(['wrong_day', []])

    flow.when({ is: 'slow_post' })
    const send = backend.answers
    send.sendLetter = no('offline')
    await flow.send()
    expect(now().trouble).toBe('offline')
    send.sendLetter = letter('l1')
    await flow.send()
    expect(inputs('sendLetter').slice(1)).toMatchObject([
      { circleId: 'home', to: 'everyone', sendAs: 'post' },
      { circleId: 'cousins', to: 'everyone', sendAs: 'post' },
    ])
    expect(flow.now()).toMatchObject({ things: [{ kind: 'letter', landsOn: '2026-12-29' }, { kind: 'letter' }] })
  })

  it('sends just the same again when no answer came, and says so when they changed it meanwhile', async () => {
    const { flow, backend, now, inputs } = await posting({ createPost: no('offline') })
    flow.write('Words')
    await flow.send()
    await flow.send()
    const [first, second] = inputs('createPost')
    expect(first).toHaveProperty('sendId')
    expect(second).toEqual(first)
    backend.answers.createPost = no('already_sent')
    flow.write('Other words')
    await flow.send()
    expect(now()).toMatchObject({ trouble: 'already_sent', words: 'Other words' })
  })

  it('has one id for each letter, the same until that one went, whatever they change meanwhile', async () => {
    const { flow, backend, inputs } = await posting({ createPost: no('offline'), sendLetter: no('offline') })
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00') })
    flow.write('Words')
    flow.choose('cousins' as never)
    await flow.send()
    flow.when({ is: 'day', day: '2026-12-29' })
    await flow.send()
    vi.setSystemTime(new Date('2026-12-26T10:07'))
    await flow.send()
    backend.answers.sendLetter = yes({ id: 'l', deliveries: [] })
    await flow.send()
    vi.useRealTimers()
    const [post] = inputs('createPost') as { sendId: string }[]
    const letters = inputs('sendLetter') as { circleId: string; sendId: string }[]
    expect(letters[1]).toEqual(letters[0])
    expect(letters.map(({ circleId }) => circleId)).toEqual(['home', 'home', 'home', 'cousins'])
    // The post may have arrived, so the first letter has its id. The second circle gets a letter of its own.
    expect(letters.slice(0, 3).every(({ sendId }) => sendId === post?.sendId)).toBe(true)
    expect(letters[3]?.sendId).not.toBe(post?.sendId)
  })

  it('goes on with the circles that are left after one was refused', async () => {
    const { flow, backend, now, inputs } = await posting()
    let n = 0
    Object.defineProperty(backend.answers, 'sendLetter', {
      enumerable: true,
      get: () =>
        (n += 1) === 2 ? { ...no('city_needed'), people: ['kavya'] } : yes({ id: `l${String(n)}`, deliveries: [] }),
    })
    flow.write('Words')
    flow.choose('cousins' as never)
    flow.when({ is: 'slow_post' })
    await flow.send()
    expect(now()).toMatchObject({ trouble: 'city_needed', cityNeeded: [{ id: 'kavya' }], sentTo: ['home'] })
    await flow.send()
    expect(inputs('sendLetter').map((input) => (input as { circleId: string }).circleId)).toEqual([
      ...['home', 'cousins', 'cousins'],
    ])
  })
})

describe('having it written down', () => {
  const draft = (status: string, more = {}) => yes({ id: 'd', status, text: null, doubtful: [], media: [], ...more })

  it('asks before AI does it, and puts what it read where the writer can correct it', async () => {
    const { flow, backend, now, inputs } = await posting({ setConsent: yes({ done: true }) })
    flow.add([picture()], 'page')
    await flow.read('page')
    expect(now().reading).toEqual({ is: 'may_we' })
    backend.answers.startLetterDraft = draft('waiting')
    backend.answers.seeLetterDraft = draft('ready', { text: 'The cows know.', doubtful: ['crows'] })
    await flow.allowAi()
    expect(now().reading).toEqual({ is: 'waiting' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(now()).toMatchObject({ words: 'The cows know.', reading: { is: 'ready', doubtful: ['crows'] } })
    flow.write('The crows know.')
    await flow.send()
    // The pages come with the draft.
    expect(inputs('createPost')).toMatchObject([{ text: 'The crows know.', mediaIds: [], draftId: 'd' }])
  })

  it('reads what they asked for, when there is a recording and a page', async () => {
    const granted = list([{ kind: 'ai_processing', granted: true }])
    const { flow, inputs } = await posting({ startLetterDraft: draft('failed'), seeConsents: granted })
    await flow.record()
    await vi.advanceTimersByTimeAsync(2000)
    await flow.stop()
    flow.add([picture()], 'page')
    await flow.read('page')
    await flow.read('voice')
    expect(inputs('startMedia').map((input) => (input as { kind: string }).kind)).toEqual(['page', 'voice'])
  })

  it('goes to one circle only when it arrives later, because there is only one reading', async () => {
    const { flow, now } = await posting({
      startLetterDraft: draft('failed'),
      seeConsents: list([{ kind: 'ai_processing', granted: true }]),
    })
    flow.choose('cousins' as never)
    flow.add([picture()], 'page')
    await flow.read('page')
    expect(now().reading).toEqual({ is: 'failed', why: 'failed' })
    flow.when({ is: 'slow_post' })
    expect(now().chosen).toEqual(['home'])
    flow.choose('cousins' as never)
    expect(now().chosen).toEqual(['cousins'])
    flow.remove(now().files[0]?.key ?? '')
    expect(now().reading).toEqual({ is: 'none' })
  })
})

describe('changing and taking away', () => {
  const post = {
    id: 'p1',
    author: { personId: 'arjun', name: 'Arjun' },
    text: 'Old',
    happened: null,
    circles: ['home'],
  }
  async function open(answers: object, which = { kind: 'post', id: 'p1' }) {
    const backend = scripted({ seeProfile: yes(ARJUN), seeCircles: list([HOME]), seePost: yes(post), ...answers })
    const flow = createThing(backend.call, which as never)
    await flow.open()
    return { backend, flow }
  }

  it('shows the new words at once, and keeps the old ones when it was refused', async () => {
    const { backend, flow } = await open({ changePost: no('offline') })
    expect(await flow.change({ text: 'New' })).toBe(false)
    expect(flow.now()).toMatchObject({
      data: { thing: { post: { text: 'Old' } }, doing: { is: 'refused', why: 'offline' } },
    })
    backend.answers.changePost = yes({ ...post, text: 'New' })
    backend.answers.seePost = yes({ ...post, text: 'New' })
    expect(await flow.change({ text: 'New' })).toBe(true)
    expect(flow.now()).toMatchObject({ data: { thing: { post: { text: 'New' } }, doing: { is: 'nothing' } } })
    flow.close()
  })

  it('takes a post away, or a letter back before it lands', async () => {
    const { flow } = await open({ deletePost: yes({ done: true }) })
    await flow.takeAway()
    expect(flow.now()).toMatchObject({ data: { doing: { is: 'taken_away' } } })

    const onItsWay = { id: 'l', from: post.author, deliveries: [{ status: 'on_its_way' }] }
    const letter = await open(
      { seeLetter: yes(onItsWay), takeBackLetter: no('letter_landed') },
      { kind: 'letter', id: 'l' },
    )
    await letter.flow.takeAway()
    expect(letter.flow.now()).toMatchObject({ data: { doing: { is: 'refused', why: 'landed' } } })
    expect(letter.backend.times('removeLetter')).toBe(0)
  })

  it('shows a letter in the reader’s own language, once it was asked for', async () => {
    const letter = { id: 'l', from: { personId: 'kavya', name: 'Kavya' }, deliveries: null }
    const { backend, flow } = await open(
      { seeLetter: yes(letter), readLetterIn: yes({ language: 'en-IN', status: 'waiting', text: null }) },
      { kind: 'letter', id: 'l' },
    )
    expect(flow.now()).toMatchObject({ data: { translation: { is: 'none' } } })
    await flow.translate()
    expect(flow.now()).toMatchObject({ data: { translation: { is: 'waiting' } } })
    backend.answers.seeLetterIn = yes({ language: 'en-IN', status: 'ready', text: 'Come home' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(flow.now()).toMatchObject({ data: { translation: { is: 'ready', text: 'Come home' } } })
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})

it('home says which letters are on their way, and does without them', async () => {
  const answers = { seeProfile: yes(ARJUN), seeCircles: list([]), seeNews: list([]) }
  expect(await loadHome(scripted(answers).call)).toMatchObject({ data: { envelopes: [] } })
  const coming = scripted({ ...answers, seeEnvelopes: list([{ id: 'l' }]) })
  expect(await loadHome(coming.call)).toMatchObject({ data: { envelopes: [{ id: 'l' }] } })
})
