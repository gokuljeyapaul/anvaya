import type { CircleId, Output, RequestInput, ThreadId, Turn } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { PutFile } from '../recording/outbox'
import { askable, firstOf } from './askable'
import type { Askable, Place } from './askable'
import { belongsTo, placesFor } from './ask-start'
import type { AskStart } from './ask-start'
import { createAfterAsking } from './after-asking'
import type { AfterAsking } from './after-asking'
import { askTrouble, troubleThere, uploadTrouble } from './ask-trouble'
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
import { newSendId } from './sharing'
import { together } from './together'
import { createUploads } from './upload'
import type { Used } from './upload'
import type { Stopped } from './waiting'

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
      /** Somebody else gets this same question, words and voice. Then there is nothing to say, only whom to choose. */
      instead: Turn | null
      /** Typed instead of spoken. What was spoken goes first. */
      words: string
      recorder: RecorderState
      secondsAllowed: number
      sending: boolean
      trouble: AskTrouble | null
      sound: PlayerState
    }
  | ({
      show: 'sent'
      who: Askable
      threadId: ThreadId
      /** The address to pass on. It is shown only now. */
      linkUrl: string
      /** `link`: whoever holds it can answer. `joined`: they sign in. `must_join`: they need an account first, so `invite`. */
      reach: 'link' | 'joined' | 'must_join'
      invitation: { is: 'none' | 'making' | 'failed' } | { is: 'ready'; linkUrl: string | null }
    } & Omit<Extract<AfterAsking, { is: 'sent' }>, 'is'>)
  /** The question isn't there any more, and its link leads nowhere. */
  | { show: 'stopped'; who: Askable; how: Stopped }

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
  /** Afterwards, while it has an `opensAt`: before anybody else learns of it. */
  stopQuestion: () => Promise<void>
}

export interface AskNeeds {
  call: Call
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** What to begin with, such as the next question for the same person. */
  start?: AskStart
}

type Asking = Extract<AskState, { show: 'question' }>
type Sent = Extract<AskState, { show: 'sent' }>

export function createAsk({ call, put, listen, sound, start = {} }: AskNeeds): AskFlow {
  const state = hold<AskState>({ show: 'loading' })
  const uploads = createUploads(call, put)
  const sendId = newSendId()
  const player = createPlayer(sound)
  const after = createAfterAsking(call)
  let secondsAllowed = 0
  const recorder = createRecorder(() => secondsAllowed, listen)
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
        after.watch(showAfter),
      ]
    }
    const before = state.now()
    if (before.show === 'sent') after.open()
    if (before.show !== 'question' && before.show !== 'sent' && before.show !== 'stopped') {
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
    const before = await questionBefore()
    if (before && !before.ok) {
      state.set({ show: troubleWith(before.error) })
      return
    }
    secondsAllowed = limits.messageSeconds
    const { people, addTo, instead } = placesFor(circles.items, me.id, start, before?.data ?? null)
    if (people.length === 0 && addTo.length === 0) {
      state.set({ show: 'nobody' })
      return
    }
    state.set({
      ...{ show: 'question', people, who: firstOf(people, start), words: start.words ?? '', secondsAllowed },
      ...{ addTo, adding: { is: 'no' }, instead },
      ...{ recorder: recorder.now(), sending: false, trouble: null, sound: player.now() },
    })
  }

  const questionBefore = async () =>
    start.insteadOf === undefined ? null : call('seeThread', { threadId: start.insteadOf })

  async function ask({ recorder: heard, words }: Asking, who: Askable): Promise<void> {
    const { circleId, personId: tellerId, byLink } = who
    const send = (question: RequestInput<'ask'>['question']) =>
      call('ask', { circleId, tellerId, question, withoutJoining: byLink, sendId, ...belongsTo(start) })
    const asked: Used<Output<'ask'>> =
      heard.is === 'recorded'
        ? await uploads.use(heard.recording, (audioId) => send({ kind: 'audio', audioId }))
        : await send({ kind: 'text', text: words.trim() })
    if (asked.ok) showSent(who, asked.data)
    else change({ sending: false, trouble: (asked.uploading ? uploadTrouble : troubleOf(byLink))(asked.error) })
  }

  async function handOver(who: Askable): Promise<void> {
    const threadId = start.insteadOf as ThreadId
    const asked = await call('handOver', { threadId, tellerId: who.personId, withoutJoining: who.byLink })
    if (asked.ok) showSent(who, asked.data)
    else change({ sending: false, trouble: troubleOf(who.byLink)(asked.error) })
  }

  /** In a gathering `too_many_tries` can mean either, so without a link it is the gathering. */
  const troubleOf = (byLink: boolean) => (byLink ? askTrouble : troubleThere)

  function showSent(who: Askable, { thread, linkUrl, expiresAt }: Output<'ask'>): void {
    const notByLink = who.joined ? 'joined' : 'must_join'
    after.begin(thread)
    const now = after.now()
    if (now.is === 'stopped') return
    const { check, opensAt, stopping } = now
    state.set({
      ...{ show: 'sent', who, threadId: thread.id, linkUrl, reach: expiresAt === null ? notByLink : 'link' },
      ...{ check, opensAt, stopping, invitation: { is: 'none' } },
    })
  }

  function showAfter(): void {
    const before = state.now()
    const now = after.now()
    if (before.show !== 'sent') return
    if (now.is === 'stopped') state.set({ show: 'stopped', who: before.who, how: now.how })
    else changeSent({ check: now.check, opensAt: now.opensAt, stopping: now.stopping })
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
    if (asking.instead) await handOver(asking.who)
    else await ask(asking, asking.who)
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      after.close()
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
    stopQuestion: after.stop,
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
export const isReady = ({
  who,
  instead,
  recorder,
  words,
}: Pick<Asking, 'who' | 'instead' | 'recorder' | 'words'>): boolean =>
  who !== null &&
  (instead !== null || recorder.is === 'recorded' || (recorder.is !== 'recording' && words.trim() !== ''))
