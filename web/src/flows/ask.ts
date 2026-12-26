import type { Check, CircleId, Output, RequestInput, ThreadId } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { PutFile } from '../recording/outbox'
import { askable, askableIn, firstOf, placesToAdd } from './askable'
import type { Askable, Place } from './askable'
import { askTrouble, uploadTrouble } from './ask-trouble'
import type { AskTrouble } from './ask-trouble'
import { hold } from './held'
import type { Flow } from './held'
import { newcomerTrouble, readNewcomer } from './newcomer'
import type { Newcomer, NewcomerTrouble } from './newcomer'
import { troubleWith } from './page'
import type { PageTrouble } from './page'
import { createPlayer } from './player'
import type { PlayerState, Sound } from './player'
import { createRecorder } from './recorder'
import type { Listen, RecorderState } from './recorder'
import { together } from './together'
import { createUploads } from './upload'
import type { Used } from './upload'

export type AskState =
  | { show: 'loading' }
  | { show: PageTrouble }
  /** No circle yet, or nobody else in one that others run. */
  | { show: 'nobody' }
  | {
      show: 'question'
      /** Empty when there is nobody yet, but somebody can be added. */
      people: Askable[]
      who: Askable | null
      /** The circles where they may add somebody without an account. */
      addTo: Place[]
      adding: { is: 'no' | 'sending' } | { is: 'refused'; trouble: NewcomerTrouble }
      /** Typed instead of spoken. What was spoken goes first. */
      words: string
      recorder: RecorderState
      secondsAllowed: number
      sending: boolean
      trouble: AskTrouble | null
      sound: PlayerState
    }
  | {
      show: 'sent'
      who: Askable
      threadId: ThreadId
      /** The address to pass on. It is shown only now. */
      linkUrl: string
      /** `link`: whoever holds it can answer. `joined`: they sign in. `must_join`: they need an account first, so `invite`. */
      reach: 'link' | 'joined' | 'must_join'
      /** Of the question itself. Until it is fine, or null, the link opens nothing. */
      check: Check | null
      invitation: { is: 'none' | 'making' | 'failed' } | { is: 'ready'; linkUrl: string | null }
    }

export interface AskFlow extends Flow<AskState> {
  open: () => Promise<void>
  close: () => void
  choose: (who: Askable | null) => void
  /** Somebody without an account. Afterwards they are chosen. */
  add: (circleId: CircleId, who: Newcomer) => Promise<void>
  write: (words: string) => void
  record: () => Promise<void>
  stop: () => Promise<void>
  playBack: () => void
  quiet: () => void
  /** Throws the recording away. */
  recordAgain: () => void
  send: () => Promise<void>
  agree: () => Promise<void>
  /** For somebody who has to join before they can answer. */
  invite: () => Promise<void>
}

export interface AskNeeds {
  call: Call
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** What to begin with, such as the next question for the same person. */
  start?: { personId?: string | undefined; circleId?: string | undefined; words?: string | undefined }
}

type Asking = Extract<AskState, { show: 'question' }>
type Sent = Extract<AskState, { show: 'sent' }>

const LOOK_AGAIN_MS = 3000

export function createAsk({ call, put, listen, sound, start = {} }: AskNeeds): AskFlow {
  const state = hold<AskState>({ show: 'loading' })
  const uploads = createUploads(call, put)
  const player = createPlayer(sound)
  let secondsAllowed = 0
  const recorder = createRecorder(() => secondsAllowed, listen)
  let timer: ReturnType<typeof setTimeout> | undefined
  let watching: (() => void)[] = []

  const change = (more: Partial<Asking>) => {
    const before = state.now()
    if (before.show === 'question') state.set({ ...before, ...more })
  }
  const changeSent = (more: Partial<Sent>) => {
    const before = state.now()
    if (before.show === 'sent') state.set({ ...before, ...more })
  }

  /** React opens twice while building. The second answer would undo what they chose after the first. */
  let loading: Promise<void> | null = null

  async function open(): Promise<void> {
    if (watching.length === 0) {
      watching = [
        recorder.watch(() => {
          change({ recorder: recorder.now() })
        }),
        player.watch(() => {
          change({ sound: player.now() })
        }),
      ]
    }
    const before = state.now()
    if (before.show === 'sent') lookAgain(before.threadId, before.check)
    if (before.show !== 'question' && before.show !== 'sent') {
      await (loading ??= load().finally(() => (loading = null)))
    }
  }

  async function load(): Promise<void> {
    state.set({ show: 'loading' })
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeLimits', {}))
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    const [me, circles, limits] = all.data
    secondsAllowed = limits.messageSeconds
    const people = circles.items.flatMap((circle) => askableIn(circle, me.id))
    const addTo = placesToAdd(circles.items, me.id)
    if (people.length === 0 && addTo.length === 0) {
      state.set({ show: 'nobody' })
      return
    }
    state.set({
      ...{ show: 'question', people, who: firstOf(people, start), words: start.words ?? '', secondsAllowed },
      ...{ addTo, adding: { is: 'no' } },
      ...{ recorder: recorder.now(), sending: false, trouble: null, sound: player.now() },
    })
  }

  async function ask({ recorder: heard, words }: Asking, who: Askable): Promise<void> {
    const { circleId, personId: tellerId, byLink } = who
    const send = (question: RequestInput<'ask'>['question']) =>
      call('ask', { circleId, tellerId, question, withoutJoining: byLink })
    const asked: Used<Output<'ask'>> =
      heard.is === 'recorded'
        ? await uploads.use(heard.recording, (audioId) => send({ kind: 'audio', audioId }))
        : await send({ kind: 'text', text: words.trim() })
    if (asked.ok) showSent(who, asked.data)
    else change({ sending: false, trouble: (asked.uploading ? uploadTrouble : askTrouble)(asked.error) })
  }

  function showSent(who: Askable, { thread, linkUrl, expiresAt }: Output<'ask'>): void {
    const notByLink = who.joined ? 'joined' : 'must_join'
    const check = thread.turns[0]?.check ?? null
    state.set({
      ...{ show: 'sent', who, threadId: thread.id, linkUrl, reach: expiresAt === null ? notByLink : 'link' },
      ...{ check, invitation: { is: 'none' } },
    })
    lookAgain(thread.id, check)
  }

  function lookAgain(threadId: ThreadId, check: Check | null): void {
    if (check?.status !== 'checking' && check?.status !== 'waiting') return
    timer = setTimeout(() => {
      void call('seeThread', { threadId }).then((seen) => {
        if (watching.length === 0) return
        const now = seen.ok ? (seen.data.turns[0]?.check ?? null) : check
        changeSent({ check: now })
        lookAgain(threadId, now)
      })
    }, LOOK_AGAIN_MS)
  }

  async function add(circleId: CircleId, typed: Newcomer): Promise<void> {
    const before = state.now()
    if (before.show !== 'question' || before.adding.is === 'sending') return
    const place = before.addTo.find((one) => one.circleId === circleId)
    const newcomer = readNewcomer(typed)
    if (!place || !newcomer) {
      change({ adding: { is: 'refused', trouble: place ? 'name' : 'not_allowed' } })
      return
    }
    change({ adding: { is: 'sending' } })
    const added = await call('addMember', { circleId, ...newcomer })
    if (added.ok) {
      const who = askable(place, added.data, true)
      change({ people: [...before.people, who], who, trouble: null, adding: { is: 'no' } })
    } else change({ adding: { is: 'refused', trouble: newcomerTrouble(added.error) } })
  }

  async function send(): Promise<void> {
    const asking = state.now()
    if (asking.show !== 'question' || asking.sending || !asking.who || !isReady(asking)) return
    player.stop()
    change({ sending: true, trouble: null })
    await ask(asking, asking.who)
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
    choose(who) {
      change({ who, trouble: null })
    },
    add,
    write(words) {
      change({ words })
    },
    record() {
      player.stop()
      return recorder.start()
    },
    stop: recorder.stop,
    playBack() {
      const heard = recorder.now()
      if (heard.is === 'recorded') void player.play('mine', heard.recording.audio)
    },
    quiet: player.stop,
    recordAgain() {
      player.stop()
      uploads.forget()
      recorder.put(null)
    },
    send,
    async agree() {
      const agreed = await call('agree', {})
      if (agreed.ok) await send()
      else change({ trouble: askTrouble(agreed.error) })
    },
    async invite() {
      const sent = state.now()
      if (sent.show !== 'sent' || sent.invitation.is === 'making') return
      changeSent({ invitation: { is: 'making' } })
      const { circleId, personId } = sent.who
      const invited = await call('invite', { circleId, who: { kind: 'already_here', personId } })
      changeSent({ invitation: invited.ok ? { is: 'ready', linkUrl: invited.data.linkUrl } : { is: 'failed' } })
    },
  }
}

/** Is there something to send? */
export const isReady = ({ who, recorder, words }: Pick<Asking, 'who' | 'recorder' | 'words'>): boolean =>
  who !== null && (recorder.is === 'recorded' || (recorder.is !== 'recording' && words.trim() !== ''))
