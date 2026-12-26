import { VOICE_PROMISES } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAloud } from '../../web/src/flows/aloud'
import { createMyVoice, isReadyToLend } from '../../web/src/flows/my-voice'
import { wavOf } from '../../web/src/recording/sample'
import { fakeMicrophone, fakeSound, no, scripted, yes } from '../support/flows'

const list = (items: unknown[]) => yes({ items, next: null })
const HOME = { id: 'home', name: 'Raman family', members: [] }
const COUSINS = { id: 'cousins', name: 'Cousins', members: [] }
const PAATI = { personId: 'kamala', name: 'Paati' }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe("lending one's voice", () => {
  const WAV = new Blob(['a made-up sample'], { type: 'audio/wav' })
  const LENT = { mediaId: 'old', circles: [{ id: 'home', name: 'Raman family' }], agreedAt: '2026-12-26T10:00:00.000Z' }

  async function open(answers: object = {}, ms = 9000) {
    const backend = scripted({
      ...{ seeCircles: list([HOME, COUSINS]), seeVoice: yes({ voice: null }) },
      ...{ startMedia: yes({ mediaId: 'new', uploadUrl: 'https://example.com' }), finishMedia: yes({}) },
      ...{ seeMedia: yes({ status: 'ready' }), lendVoice: yes({ voice: LENT }), ...answers },
    })
    const flow = createMyVoice({
      ...{ call: backend.call, put: () => Promise.resolve(true), listen: fakeMicrophone().listen, sound: fakeSound },
      asSample: () => Promise.resolve({ audio: WAV, ms }),
    })
    await flow.open()
    const seen = () => {
      const now = flow.now()
      if (now.show !== 'voice') throw new Error(`It shows ${now.show}`)
      return now
    }
    const talks = async () => {
      await flow.record()
      await vi.advanceTimersByTimeAsync(5000)
      await flow.stop()
    }
    return { backend, flow, seen, talks }
  }

  it('goes nowhere without a recording made for it, a circle and a clear yes', async () => {
    const { backend, flow, seen, talks } = await open()
    // Nothing is chosen for them.
    expect(seen()).toMatchObject({ lent: null, chosen: [], hasAgreed: false, doing: 'nothing' })
    await talks()
    flow.choose('home' as never)
    expect(isReadyToLend(seen())).toBe(false)
    await flow.lend()
    expect(backend.times('startMedia') + backend.times('lendVoice')).toBe(0)

    flow.agree(true)
    expect(isReadyToLend(seen())).toBe(true)
    backend.answers.seeVoice = yes({ voice: LENT })
    await flow.lend()
    const sent = (name: string) => backend.asked.find((one) => one.name === name)?.input
    expect(sent('startMedia')).toEqual({ kind: 'voice_sample', contentType: 'audio/wav', bytes: WAV.size })
    expect(sent('lendVoice')).toEqual({ mediaId: 'new', circleIds: ['home'], understood: [...VOICE_PROMISES] })
    // The next change needs a yes of its own.
    expect(seen()).toMatchObject({ lent: LENT, doing: 'lent', hasAgreed: false, recorder: { is: 'empty' } })
    flow.close()
  })

  it('waits until the sample was cleaned, and says when it cannot be used', async () => {
    const { backend, flow, seen, talks } = await open({ seeMedia: yes({ status: 'waiting' }) })
    await talks()
    flow.choose('home' as never)
    flow.agree(true)
    const lending = flow.lend()
    await vi.advanceTimersByTimeAsync(2500)
    expect([seen().doing, backend.times('lendVoice')]).toEqual(['lending', 0])
    backend.answers.seeMedia = yes({ status: 'refused' })
    await vi.advanceTimersByTimeAsync(2000)
    await lending
    expect(seen()).toMatchObject({ doing: 'nothing', trouble: 'sample_refused', hasAgreed: true })
    expect(backend.times('lendVoice')).toBe(0)
    flow.close()
  })

  it('says that a sample is too short before it sends it, and keeps everything without a connection', async () => {
    const short = await open({}, 2000)
    await short.talks()
    short.flow.choose('home' as never)
    short.flow.agree(true)
    await short.flow.lend()
    expect([short.seen().trouble, short.backend.times('startMedia')]).toEqual(['too_short', 0])
    short.flow.close()

    const { backend, flow, seen, talks } = await open({ lendVoice: no('offline') })
    await talks()
    flow.choose('home' as never)
    flow.agree(true)
    await flow.lend()
    expect(seen()).toMatchObject({ trouble: 'offline', recorder: { is: 'recorded' }, chosen: ['home'] })
    backend.answers.lendVoice = yes({ voice: LENT })
    await flow.lend()
    // The sample arrived the first time.
    expect(backend.times('startMedia')).toBe(1)
    flow.close()
  })

  it('changes the circles without a new recording, but not without a new yes', async () => {
    const { backend, flow, seen } = await open({ seeVoice: yes({ voice: LENT }) })
    expect(seen()).toMatchObject({ lent: LENT, chosen: ['home'], hasAgreed: false })
    flow.choose('cousins' as never)
    expect(isReadyToLend(seen())).toBe(false)
    flow.agree(true)
    await flow.lend()
    expect(backend.asked.findLast(({ name }) => name === 'lendVoice')?.input).toMatchObject({
      ...{ mediaId: 'old', circleIds: ['home', 'cousins'] },
    })
    expect(backend.times('startMedia')).toBe(0)
    flow.close()
  })

  it('is taken back at once, and says so only when it is true', async () => {
    const { backend, flow, seen } = await open({ seeVoice: yes({ voice: LENT }), takeVoiceBack: no('offline') })
    await flow.takeBack()
    expect(seen()).toMatchObject({ lent: LENT, doing: 'nothing', trouble: 'offline' })
    backend.answers.takeVoiceBack = yes({ done: true })
    backend.answers.seeVoice = yes({ voice: null })
    await flow.takeBack()
    expect(seen()).toMatchObject({ lent: null, chosen: [], doing: 'taken_back', trouble: null })
    flow.close()
  })
})

describe('stories read aloud in a circle', () => {
  const COPIED = { kind: 'copied', person: PAATI }
  const reading = (id: string, more = {}) => ({
    ...{ id, status: 'ready', madeByAi: true, voice: COPIED, askedBy: { personId: 'arjun', name: 'Arjun' }, ...more },
  })
  const ASKED = { taleId: 'squirrel', language: 'en-IN', voiceOf: 'kamala' } as never

  async function open(answers: object = {}) {
    const speaker = fakeSound()
    const backend = scripted({
      ...{ seeProfile: yes({ id: 'arjun', name: 'Arjun' }), seeCircle: yes(HOME), seeTales: list([]) },
      ...{ seeVoices: list([PAATI]), seeReadings: list([]), ...answers },
    })
    const flow = createAloud({ call: backend.call, circleId: 'home' as never, sound: () => speaker, everyMs: 10_000 })
    await flow.open()
    const seen = () => {
      const now = flow.now()
      if (now.show !== 'ready') throw new Error(`It shows ${now.show}`)
      return now.data
    }
    return { backend, flow, seen, speaker }
  }

  it('shows whose voice is lent here, asks for a tale, and looks again until it is read', async () => {
    const { backend, flow, seen } = await open({ askForReading: yes(reading('r', { status: 'waiting' })) })
    expect(seen().voices).toEqual([PAATI])
    backend.answers.seeReadings = list([reading('r', { status: 'waiting' })])
    await flow.ask(ASKED)
    expect(backend.asked.find(({ name }) => name === 'askForReading')?.input).toEqual({
      ...{ circleId: 'home', what: { kind: 'tale', taleId: 'squirrel' }, language: 'en-IN', voiceOf: 'kamala' },
    })
    expect(seen()).toMatchObject({ doing: { is: 'asked', readingId: 'r', inStandard: false } })
    expect(seen().readings).toMatchObject([{ reading: { status: 'waiting' }, mayDelete: true }])
    backend.answers.seeReadings = list([reading('r')])
    await vi.advanceTimersByTimeAsync(3000)
    expect(seen().readings[0]?.reading.status).toBe('ready')
    flow.close()
  })

  it('says when it comes in the standard voice after all', async () => {
    const standard = reading('r', { voice: { kind: 'standard' } })
    const { flow, seen } = await open({ askForReading: yes(standard), seeReadings: list([standard]) })
    await flow.ask(ASKED)
    expect(seen().doing).toEqual({ is: 'asked', readingId: 'r', inStandard: true })
    flow.close()
  })

  it('plays with a new address each time, and stops at once when the voice was taken back', async () => {
    const url = 'https://example.com/r'
    const { backend, flow, seen, speaker } = await open({
      ...{ seeReadings: list([reading('r')]), seeReading: yes(reading('r', { url })) },
    })
    void flow.play('r' as never)
    await vi.advanceTimersByTimeAsync(0)
    expect([speaker.isPlaying, speaker.src, seen().sound]).toMatchObject([true, url, { is: 'playing', what: 'r' }])
    backend.answers.seeReadings = list([])
    backend.answers.seeVoices = list([])
    await vi.advanceTimersByTimeAsync(10_000)
    expect([speaker.isPlaying, speaker.src, seen().sound.is, seen().voices]).toEqual([false, '', 'quiet', []])
    flow.close()
  })

  it('may be deleted by whoever asked and by whoever lent the voice, and by nobody else', async () => {
    const by = (personId: string) => ({ askedBy: { personId, name: personId } })
    const mine = { voice: { kind: 'copied', person: { personId: 'arjun', name: 'Arjun' } } }
    const readings = [reading('a'), reading('b', by('meera')), reading('c', { ...by('meera'), ...mine })]
    const { backend, flow, seen } = await open({ seeReadings: list(readings), deleteReading: no('offline') })
    expect(seen().readings.map(({ mayDelete }) => mayDelete)).toEqual([true, false, true])
    await flow.remove('a' as never)
    expect(seen().doing).toEqual({ is: 'refused', why: 'offline' })
    backend.answers.deleteReading = yes({ done: true })
    backend.answers.seeReadings = list(readings.slice(1))
    await flow.remove('a' as never)
    expect([seen().doing, seen().readings.length]).toEqual([{ is: 'nothing' }, 2])
    flow.close()
  })

  it('asks whether somebody is really them before their voice could be offered', async () => {
    const member = (id: string, confirmed: string | null, joined = true) => ({ id, name: id, joined, confirmed })
    const members = [member('kamala', 'invited'), member('raman', 'waiting', false), member('meera', null)]
    const { backend, flow, seen } = await open({
      ...{ seeCircle: yes({ ...HOME, members }), changeRelationship: yes({}), seeVoices: list([]) },
    })
    expect(seen().toConfirm.map(({ id }) => id)).toEqual(['kamala'])
    backend.answers.seeCircle = yes({ ...HOME, members: [member('kamala', 'yes')] })
    backend.answers.seeVoices = list([PAATI])
    await flow.isThem('kamala' as never, true)
    expect(backend.asked.find(({ name }) => name === 'changeRelationship')?.input).toEqual({
      ...{ circleId: 'home', personId: 'kamala', isThem: true },
    })
    expect([seen().toConfirm, seen().voices]).toEqual([[], [PAATI]])
    flow.close()
  })
})

it('makes a plain sound file of what the phone recorded', async () => {
  const wav = wavOf(new Float32Array([0, 1, -1, 2]), 24_000)
  const view = new DataView(await wav.arrayBuffer())
  const word = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4))
  expect([wav.type, word(0), word(8), word(12), word(36)]).toEqual(['audio/wav', 'RIFF', 'WAVE', 'fmt ', 'data'])
  // Plain sound, one channel, 24,000 times a second, 16 bits.
  expect([20, 22, 34].map((at) => view.getUint16(at, true))).toEqual([1, 1, 16])
  expect([4, 24, 28, 40].map((at) => view.getUint32(at, true))).toEqual([44, 24_000, 48_000, 8])
  expect([44, 46, 48, 50].map((at) => view.getInt16(at, true))).toEqual([0, 32_767, -32_767, 32_767])
})
