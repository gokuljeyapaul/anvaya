import type { Output } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { Recording } from '../recording/microphone'
import { createOutbox } from '../recording/outbox'
import type { DraftStore, PutFile } from '../recording/outbox'
import { inMemoryIfNeeded } from './drafts'
import { hold } from './held'
import type { Flow } from './held'
import { createPlayer, whyNoSound } from './player'
import type { Address, PlayerState, Sound } from './player'
import { keyFor } from './private-link'
import type { Refused } from './page'
import { findPage } from './page-aloud'
import type { PagePart, PageSounds, PageToHear } from './page-aloud'
import { together } from './together'
import { createRecorder } from './recorder'
import type { Listen, RecorderState } from './recorder'

export type Question = Output<'seeQuestion'>

interface Always {
  /** What he recorded. He can play it in every state that has it. */
  mine: Recording | null
  /** Who asks, once we know. Not after a reload without a line. */
  question: Question | null
  /** `what` is `question`, `read_aloud`, `mine` or `page`. */
  sound: PlayerState
}

export type AnswerState = Always &
  (
    | { show: 'loading' }
    | { show: 'offline' }
    | { show: 'failed' }
    /** The link is good, but its question is just being looked at again. Say so calmly: it opens by itself. */
    | { show: 'being_checked' }
    /** Answered already, older than a week, or taken back. Also when the address had no secret in it. */
    | { show: 'link_unusable' }
    | {
        show: 'question'
        question: Question
        recorder: RecorderState
        secondsAllowed: number
        /** His answer to "May Anvaya write this down and translate it?" Null until he has given one. */
        aiAllowed: boolean | null
      }
    | { show: 'sending' }
    /** Safe on this phone, and sent by itself as soon as it can be. `sendNow` tries at once. */
    | { show: 'kept' }
    /** It can't be sent any more. It is still on this phone. */
    | { show: 'refused' }
    | { show: 'sent' }
  )

export interface AnswerFlow extends Flow<AnswerState> {
  open: () => Promise<void>
  close: () => void
  /** The original voice of whoever asked. Or the reading by AI, when it was typed. Nothing when there is neither. */
  playQuestion: () => Promise<void>
  /** Made by AI: say so. */
  playReadAloud: () => Promise<void>
  playMine: () => Promise<void>
  /** The button for hearing what this page says, in his language. Null when there is none, and while he records. */
  pageToHear: (part: PagePart) => PageToHear | null
  /** Made by AI: say so. */
  hearPage: (part: PagePart) => Promise<void>
  quiet: () => void
  record: () => Promise<void>
  stop: () => Promise<void>
  recordAgain: () => Promise<void>
  allowAi: (allowed: boolean) => void
  send: () => Promise<void>
  sendNow: () => Promise<void>
}

export interface AnswerNeeds {
  /** Made with this secret as its `linkToken`. */
  call: Call
  secret: string
  drafts: DraftStore
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** Without them, no page can be heard. */
  pages?: PageSounds
}

type Telling = Extract<AnswerState, { show: 'question' }>

/** An address plays for ten minutes. */
const ASK_AGAIN_AFTER_MS = 9 * 60_000
const LOOK_AGAIN_MS = 5000
const FIRST_WAIT_MS = 5000
const LONGEST_WAIT_MS = 5 * 60_000

export function createAnswer({ call, secret, drafts, put, listen, sound, pages }: AnswerNeeds): AnswerFlow {
  const state = hold<AnswerState>({ show: 'loading', mine: null, question: null, sound: { is: 'quiet' } })
  const store = inMemoryIfNeeded(drafts)
  const player = createPlayer(sound)
  let secondsAllowed = 0
  const recorder = createRecorder(() => secondsAllowed, listen)
  const keys = keyFor(secret).then((key) => ({ toSend: key, recorded: `${key}-recorded` }))
  const outbox = keys.then(({ toSend }) => createOutbox(toSend, store, call, put))
  let askedAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let watching: (() => void)[] = []

  const always = (): Always => {
    const { mine, question } = state.now()
    return { mine, question, sound: player.now() }
  }
  const change = (more: Partial<Omit<Telling, 'show'>>) => {
    const before = state.now()
    if (before.show === 'question') state.set({ ...before, ...more })
  }

  async function heard(): Promise<void> {
    const now = recorder.now()
    change({ recorder: now, mine: now.is === 'recorded' ? now.recording : null })
    if (now.is !== 'recorded') return
    const { audio, contentType } = now.recording
    // He hasn't said anything about AI yet, so what is kept here is never sent as it is.
    await store.save((await keys).recorded, { recording: audio, contentType, aiAllowed: false, uploadedAs: null })
  }

  /** Twice at the same moment would send his story twice, and the second one would be refused. */
  let opening: Promise<void> | null = null
  let delivering: Promise<void> | null = null

  function open(): Promise<void> {
    if (watching.length === 0) {
      watching = [
        recorder.watch(() => void heard()),
        player.watch(() => {
          state.set({ ...state.now(), sound: player.now() })
        }),
      ]
    }
    return (opening ??= load().finally(() => (opening = null)))
  }

  async function load(): Promise<void> {
    clearTimeout(timer)
    const { show } = state.now()
    if (show === 'question' || show === 'sending' || show === 'sent') return
    const { toSend, recorded } = await keys
    const waiting = await store.load(toSend)
    if (waiting) {
      state.set({ ...always(), mine: { audio: waiting.recording, contentType: waiting.contentType }, show: 'sending' })
      await deliver()
      return
    }
    if (show !== 'being_checked') state.set({ ...always(), show: 'loading' })
    const unsent = await store.load(recorded)
    const mine = unsent && { audio: unsent.recording, contentType: unsent.contentType }
    const all = await together(call('seeQuestion', {}), call('seeLimits', {}))
    if (!all.ok) {
      noQuestion(all.error, mine, show === 'being_checked')
      return
    }
    const [question, limits] = all.data
    askedAt = Date.now()
    secondsAllowed = limits.storySeconds
    if (mine) recorder.put(mine)
    state.set({
      ...{ show: 'question', question, mine, recorder: recorder.now() },
      ...{ secondsAllowed, aiAllowed: null, sound: player.now() },
    })
  }

  /** While he waits for it, a moment without a connection changes nothing. */
  function noQuestion(error: Refused, mine: Recording | null, wasWaiting: boolean): void {
    const why = wasWaiting && error === 'offline' ? 'being_checked' : whyNoQuestion(error)
    state.set({ ...always(), mine, show: why })
    if (why === 'being_checked' && watching.length > 0) timer = setTimeout(() => void open(), LOOK_AGAIN_MS)
  }

  const deliver = (wait = FIRST_WAIT_MS) => (delivering ??= tryToSend(wait).finally(() => (delivering = null)))

  async function tryToSend(wait: number, isAgain = false): Promise<void> {
    clearTimeout(timer)
    const { toSend, recorded } = await keys
    const draft = await store.load(toSend)
    const delivery = await (await outbox).deliver()
    if (delivery === 'refused' && draft?.uploadedAs && !isAgain) {
      // What had arrived was cleared after a day. The phone still has it.
      await (await outbox).keep(draft)
      return tryToSend(wait, true)
    }
    if (delivery === 'waiting') {
      state.set({ ...always(), show: 'kept' })
      if (watching.length > 0) timer = setTimeout(() => void deliver(Math.min(wait * 2, LONGEST_WAIT_MS)), wait)
      return
    }
    if (delivery === 'sent') await store.remove(recorded)
    state.set({ ...always(), show: delivery === 'refused' ? 'refused' : 'sent' })
  }

  /** Its addresses last for minutes, and the reading by AI may have come meanwhile. */
  async function lookAgain(): Promise<Result<Question>> {
    const seen = await call('seeQuestion', {})
    if (seen.ok) {
      askedAt = Date.now()
      change({ question: seen.data })
    }
    return seen
  }

  async function addressOf(which: 'originalUrl' | 'readAloudUrl'): Promise<Address> {
    let url = state.now().question?.[which] ?? null
    if (Date.now() - askedAt > ASK_AGAIN_AFTER_MS || !url) {
      const seen = await lookAgain()
      if (!seen.ok) return { why: whyNoSound(seen.error) }
      url = seen.data[which]
    }
    return url ? { url } : { why: 'still_working' }
  }

  const playReadAloud = async () => {
    await player.play('read_aloud', () => addressOf('readAloudUrl'))
  }

  /** Not while he records, or the microphone hears it too. */
  const pageNow = (part: PagePart) => {
    const { question } = state.now()
    const isBusy = ['asking', 'recording'].includes(recorder.now().is)
    return question && pages && !isBusy ? findPage(pages, question.language, part) : null
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      clearTimeout(timer)
      recorder.close()
      player.stop()
      for (const leave of watching.splice(0)) leave()
    },
    async playQuestion() {
      const { question } = state.now()
      const isSilent = question?.question != null && !question.originalUrl && !question.readAloudUrl
      if (isSilent) await lookAgain()
      const now = state.now().question
      if (now?.readAloudUrl && !now.originalUrl) await playReadAloud()
      else if (!isSilent) await player.play('question', () => addressOf('originalUrl'))
    },
    playReadAloud,
    async playMine() {
      const { mine } = state.now()
      if (mine) await player.play('mine', mine.audio)
    },
    pageToHear(part) {
      const page = pageNow(part)
      return page && { language: page.language, hear: page.hear, byAi: page.byAi }
    },
    async hearPage(part) {
      const page = pageNow(part)
      if (page) await player.play('page', page.url)
    },
    quiet: player.stop,
    record() {
      player.stop()
      return recorder.start()
    },
    stop: recorder.stop,
    async recordAgain() {
      player.stop()
      recorder.put(null)
      await store.remove((await keys).recorded)
    },
    allowAi(aiAllowed) {
      change({ aiAllowed })
    },
    async send() {
      const telling = state.now()
      if (telling.show !== 'question' || telling.recorder.is !== 'recorded' || telling.aiAllowed === null) return
      const { audio: recording, contentType } = telling.recorder.recording
      player.stop()
      state.set({ ...always(), show: 'sending' })
      await (await outbox).keep({ recording, contentType, aiAllowed: telling.aiAllowed })
      await deliver()
    },
    async sendNow() {
      if (state.now().show !== 'kept') return
      state.set({ ...always(), show: 'sending' })
      await deliver()
    },
  }
}

function whyNoQuestion(error: Refused): 'link_unusable' | 'being_checked' | 'offline' | 'failed' {
  if (error === 'link_unusable' || error === 'sign_in_required') return 'link_unusable'
  if (error === 'still_working') return 'being_checked'
  return error === 'offline' ? 'offline' : 'failed'
}
