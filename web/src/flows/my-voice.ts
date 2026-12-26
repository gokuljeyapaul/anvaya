import type { Circle, CircleId, LentVoice, MediaId } from '@anvaya/shared'
import { VOICE_PROMISES } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { PutFile } from '../recording/outbox'
import type { Sample } from '../recording/sample'
import { createFilesUp } from './files-up'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage, troubleWith } from './page'
import type { PageTrouble, Refused } from './page'
import { createPlayer } from './player'
import type { PlayerState, Sound } from './player'
import { createRecorder } from './recorder'
import type { Listen, RecorderState } from './recorder'
import { together } from './together'

/**
 * Nothing was lent then, and the recording is still there. `too_short`: at least three seconds are needed.
 * `sample_refused`: it can't be used, so they record another one.
 */
export type VoiceTrouble = PageTrouble | 'too_short' | 'sample_refused' | 'storage_full' | 'too_many_files'

export interface MyVoice {
  show: 'voice'
  circles: Circle[]
  /** Null while they haven't lent it. */
  lent: LentVoice | null
  /** Where it may be used. It begins as it is now, and nothing is chosen for them. */
  chosen: CircleId[]
  /** Their yes to every one of `VOICE_PROMISES`. Each change needs a new one. */
  hasAgreed: boolean
  recorder: RecorderState
  sound: PlayerState
  secondsAllowed: number
  doing: 'nothing' | 'lending' | 'taking_back' | 'lent' | 'taken_back'
  trouble: VoiceTrouble | null
}
export type MyVoiceState = { show: 'loading' } | { show: PageTrouble | 'gone' } | MyVoice

export interface MyVoiceFlow extends Flow<MyVoiceState> {
  open: () => Promise<void>
  close: () => void
  record: () => Promise<void>
  stop: () => Promise<void>
  playBack: () => void
  quiet: () => void
  recordAgain: () => void
  /** Chooses a circle, or no longer. */
  choose: (circleId: CircleId) => void
  agree: (yes: boolean) => void
  /** Also for other circles, or a new recording. Whatever was read with the one before is then deleted. */
  lend: () => Promise<void>
  /** Deletes the recording and everything read in their voice. Say that before. */
  takeBack: () => Promise<void>
}

interface VoiceNeeds {
  call: Call
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** `asSample` in a browser. */
  asSample: (recording: Blob) => Promise<Sample>
}

/** No longer than a sample may be, with a little room. */
const SECONDS = 14
const SHORTEST_MS = 3000
const LOOK_AGAIN_MS = 1000
const MOST_LOOKS = 60

const TROUBLE: Partial<Record<Refused, VoiceTrouble>> = {
  file_type_refused: 'sample_refused',
  file_too_big: 'sample_refused',
  storage_full: 'storage_full',
  too_many_files: 'too_many_files',
}

type Mine = Pick<MyVoice, 'chosen' | 'hasAgreed' | 'doing' | 'trouble'>
type Lent = { ok: true } | { ok: false; why: VoiceTrouble }
const no = (why: VoiceTrouble) => ({ ok: false, why }) as const
const refused = (error: Refused) => no(TROUBLE[error] ?? troubleWith(error))

const isBusy = ({ doing }: Pick<MyVoice, 'doing'>) => doing === 'lending' || doing === 'taking_back'

export function isReadyToLend(state: MyVoice): boolean {
  const { recorder, lent, chosen, hasAgreed } = state
  const hasSample = recorder.is === 'recorded' || (lent !== null && recorder.is !== 'recording')
  return hasSample && chosen.length > 0 && hasAgreed && !isBusy(state)
}

export function createMyVoice({ call, put, listen, sound, asSample }: VoiceNeeds): MyVoiceFlow {
  const filesUp = createFilesUp(call, put)
  const player = createPlayer(sound)
  const recorder = createRecorder(() => SECONDS, listen)
  const mine = hold<Mine>({ chosen: [], hasAgreed: false, doing: 'nothing', trouble: null })
  let made: { of: Blob; sample: Sample } | null = null

  const page = createPage(async () => {
    const all = await together(call('seeCircles', {}), call('seeVoice', {}))
    if (!all.ok) return all
    const [{ items: circles }, { voice: lent }] = all.data
    mine.set({ ...mine.now(), chosen: lent?.circles.map(({ id }) => id) ?? [] })
    return { ok: true, data: { circles, lent } }
  })
  const state = madeOf([page, recorder, player, mine], (): MyVoiceState => {
    const now = page.now()
    if (now.show !== 'ready') return now
    const heard = { recorder: recorder.now(), sound: player.now(), secondsAllowed: SECONDS }
    return { show: 'voice', ...now.data, ...heard, ...mine.now() }
  })
  const change = (more: Partial<Mine>) => {
    mine.set({ ...mine.now(), ...more })
  }

  /** It can be used once hidden details were taken out of it. */
  async function untilReady(mediaId: MediaId): Promise<Lent> {
    for (let look = 0; look < MOST_LOOKS; look += 1) {
      const seen = await call('seeMedia', { mediaId })
      if (!seen.ok) return refused(seen.error)
      if (seen.data.status === 'ready') return { ok: true }
      if (seen.data.status === 'refused') return no('sample_refused')
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
    }
    return no('failed')
  }

  async function sendSample(recording: Blob): Promise<{ ok: true; id: MediaId } | Extract<Lent, { ok: false }>> {
    try {
      if (made?.of !== recording) made = { of: recording, sample: await asSample(recording) }
    } catch {
      return no('sample_refused')
    }
    const { audio, ms } = made.sample
    if (ms < SHORTEST_MS) return no('too_short')
    const sent = await filesUp.send([{ kind: 'voice_sample', file: audio, contentType: 'audio/wav' }], 'voice')
    if (!sent.ok) return refused(sent.error)
    const [id] = sent.data
    if (id === undefined) return no('failed')
    const ready = await untilReady(id)
    return ready.ok ? { ok: true, id } : ready
  }

  async function lendIt({ recorder: heard, lent, chosen }: MyVoice): Promise<Lent> {
    const sample =
      heard.is === 'recorded' ? await sendSample(heard.recording.audio) : lent && { ok: true, id: lent.mediaId }
    if (!sample) return no('failed')
    if (!('id' in sample)) return sample
    const done = await call('lendVoice', { mediaId: sample.id, circleIds: chosen, understood: [...VOICE_PROMISES] })
    return done.ok ? { ok: true } : refused(done.error)
  }

  async function takeItBack(): Promise<Lent> {
    const done: Result<unknown> = await call('takeVoiceBack', {})
    return done.ok ? { ok: true } : refused(done.error)
  }

  /** What is shown afterwards is what the backend has. */
  async function does(what: () => Promise<Lent>, doing: 'lending' | 'taking_back', done: 'lent' | 'taken_back') {
    player.stop()
    change({ doing, trouble: null })
    const result = await what()
    if (!result.ok) {
      change({ doing: 'nothing', trouble: result.why })
      return
    }
    recorder.put(null)
    await page.open()
    change({ doing: done, hasAgreed: false })
  }

  return {
    ...{ now: state.now, watch: state.watch, open: page.open, stop: recorder.stop, quiet: player.stop },
    close() {
      page.close()
      recorder.close()
      player.stop()
    },
    record() {
      player.stop()
      change({ doing: 'nothing', trouble: null })
      return recorder.start()
    },
    playBack() {
      const heard = recorder.now()
      if (heard.is === 'recorded') void player.play('mine', heard.recording.audio)
    },
    recordAgain() {
      player.stop()
      recorder.put(null)
      change({ trouble: null })
    },
    choose(circleId) {
      const { chosen } = mine.now()
      const without = chosen.filter((id) => id !== circleId)
      change({ chosen: without.length < chosen.length ? without : [...chosen, circleId], doing: 'nothing' })
    },
    agree(hasAgreed) {
      change({ hasAgreed })
    },
    async lend() {
      const now = state.now()
      if (now.show === 'voice' && isReadyToLend(now)) await does(() => lendIt(now), 'lending', 'lent')
    },
    async takeBack() {
      const now = state.now()
      if (now.show === 'voice' && !isBusy(now)) await does(takeItBack, 'taking_back', 'taken_back')
    },
  }
}
