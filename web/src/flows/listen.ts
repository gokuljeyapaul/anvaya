import type { Member, PersonId, Thread, ThreadId, Turn, TurnId, Understanding } from '@anvaya/shared'
import type { Call } from '../api/client'
import { captionsOf } from './captions'
import type { Caption } from './captions'
import { createHeard } from './heard'
import { hold } from './held'
import type { Flow } from './held'
import { createLooking } from './looking'
import type { Kept } from './looking'
import { troubleWith } from './page'
import type { PageTrouble } from './page'
import { createPlayer, voiceOf } from './player'
import type { PlayerState, Sound } from './player'
import { together } from './together'
import { stopTurn } from './waiting'
import type { Stopped, Stopping } from './waiting'

/** What AI wrote down. The recording plays, whatever this says. */
export type Words =
  | { is: 'ready'; language: string; lines: Caption[] }
  /** `not_allowed`: whoever told it said no to AI, or hasn't been asked. */
  | { is: Exclude<Understanding['status'], 'ready'> | 'not_allowed' }

interface Seen {
  me: PersonId
  thread: Thread
  /** For `nameIn`. Empty when they couldn't be asked for. */
  members: Member[]
  question: Turn | null
  /** `what` is the id of a turn. */
  sound: PlayerState
  /** Of their own question, while it has an `opensAt`. */
  stopping: Exclude<Stopping, { is: 'stopped' }>
}

export type ListenState =
  | { show: 'loading' }
  /** `gone`: they were looking at it, and it isn't there for them any more. */
  | { show: PageTrouble | 'gone' }
  /** Their own question, that they stopped before it opened. */
  | { show: 'stopped'; how: Stopped }
  /** Nobody has told a story yet, or none that this person may hear. */
  | (Seen & { show: 'no_story_yet' })
  | (Seen & {
      show: 'story'
      story: Turn
      replies: Turn[]
      words: Words
      /** By AI, for whoever asked: say so. */
      nextQuestion: string | null
      /** Only whoever asked can say "Yes, that's them". Before it nobody else hears the story, and after it the whole circle does. */
      mayConfirm: boolean
      confirming: boolean
      trouble: PageTrouble | null
    })

export interface ListenFlow extends Flow<ListenState> {
  open: () => Promise<void>
  close: () => void
  /** The original recording of a turn. Once a story has played to its end, it is no longer new. */
  play: (turnId: TurnId) => Promise<void>
  quiet: () => void
  confirm: () => Promise<void>
  /** Their own question, while it has an `opensAt`: before anybody else learns of it. */
  stopQuestion: () => Promise<void>
  kept: Kept
}

const WORDS_EVERY_MS = 3000
const LOOK_EVERY_MS = 15_000

export function createListen({
  call,
  threadId,
  sound,
}: {
  call: Call
  threadId: ThreadId
  sound: () => Sound
}): ListenFlow {
  const state = hold<ListenState>({ show: 'loading' })
  const player = createPlayer(sound)
  let members: Member[] = []
  let stopWatching: (() => void) | null = null
  let wasShown = false
  const heard = createHeard(call)

  async function open(): Promise<void> {
    if (state.now().show === 'stopped') return
    stopWatching ??= player.watch(() => {
      const before = state.now()
      if (before.show === 'story' || before.show === 'no_story_yet') state.set({ ...before, sound: player.now() })
    })
    if (!('thread' in state.now())) state.set({ show: 'loading' })
    await looking.now()
  }

  async function ask(isLatest: () => boolean): Promise<boolean> {
    const seen = await together(call('seeProfile', {}), call('seeThread', { threadId }))
    if (!isLatest()) return seen.ok
    if (seen.ok) {
      const [me, thread] = seen.data
      // Nothing waits for names: without them, everybody has their own.
      const circle = await call('seeCircle', { circleId: thread.circleId })
      if (!isLatest()) return true
      if (circle.ok) ({ members } = circle.data)
      show(me.id, thread)
      void heard.look(me.id, [thread])
    } else refused(troubleWith(seen.error))
    return seen.ok
  }

  const looking = createLooking({
    ask,
    wait: () => waitFor(state.now()),
    isOver: () => ['signed_out', 'not_found', 'gone', 'stopped'].includes(state.now().show),
    isShown: () => 'thread' in state.now(),
    hide() {
      state.set({ show: 'loading' })
    },
  })

  /** What they are looking at is better than nothing, unless it isn't theirs any more. */
  function refused(trouble: PageTrouble): void {
    const isOver = trouble === 'signed_out' || trouble === 'not_found'
    if ('thread' in state.now() && !isOver && looking.mayStay()) return
    if (isOver || looking.isLess()) player.forget()
    state.set({ show: trouble === 'not_found' && wasShown ? 'gone' : trouble })
  }

  function show(me: PersonId, thread: Thread): void {
    const question = thread.turns.find(({ kind }) => kind === 'question') ?? null
    const story = thread.turns.find(({ kind }) => kind === 'story')
    const before = state.now()
    const isSame = 'thread' in before
    wasShown = true
    const seen = {
      ...{ me, members, thread, question, sound: player.now() },
      stopping: isSame ? before.stopping : ({ is: 'no' } as const),
    }
    if (!story) {
      state.set({ ...seen, show: 'no_story_yet' })
      return
    }
    state.set({
      ...{ ...seen, show: 'story', story, words: wordsOf(story) },
      replies: thread.turns.filter(({ kind }) => kind === 'reply'),
      nextQuestion: story.understanding?.nextQuestion ?? null,
      mayConfirm: !story.speakerConfirmed && thread.askedBy.personId === me,
      // Looking again takes nothing away that they are doing.
      confirming: before.show === 'story' && before.confirming,
      trouble: before.show === 'story' ? before.trouble : null,
    })
  }

  return {
    ...{ now: state.now, watch: state.watch, kept: looking.kept },
    open,
    close() {
      looking.stop()
      player.stop()
      stopWatching?.()
      stopWatching = null
    },
    async play(turnId) {
      const how = await player.play(turnId, voiceOf(call, turnId))
      const now = state.now()
      if (how === 'ended' && 'thread' in now) await heard.played(now.me, now.thread, turnId)
    },
    quiet: player.stop,
    async stopQuestion() {
      const before = state.now()
      if (!('thread' in before) || !before.question?.opensAt || before.stopping.is === 'working') return
      state.set({ ...before, stopping: { is: 'working' } })
      const done = await stopTurn(call, before.question)
      if (done.is === 'stopped') {
        looking.stop()
        state.set({ show: 'stopped', how: done.how })
        return
      }
      const now = state.now()
      if ('thread' in now) state.set({ ...now, stopping: done })
      if (done.why === 'too_late' && stopWatching) await open()
    },
    async confirm() {
      const before = state.now()
      if (before.show !== 'story' || !before.mayConfirm || before.confirming) return
      state.set({ ...before, confirming: true, trouble: null })
      const confirmed = await call('confirmSpeaker', { turnId: before.story.id })
      const now = state.now()
      if (now.show !== 'story') return
      state.set({
        ...{ ...now, confirming: false, mayConfirm: !confirmed.ok, story: confirmed.ok ? confirmed.data : now.story },
        trouble: confirmed.ok ? null : troubleWith(confirmed.error),
      })
    },
  }
}

export function wordsOf({ understanding }: Turn): Words {
  if (!understanding) return { is: 'not_allowed' }
  if (understanding.status !== 'ready') return { is: understanding.status }
  const language = understanding.transcript?.language ?? ''
  return { is: 'ready', language, lines: captionsOf(understanding) }
}

/** What isn't there yet is asked for again, and whether what they see is still there. */
function waitFor(state: ListenState): number | undefined {
  if (!('thread' in state)) return undefined
  return state.show === 'story' && state.words.is === 'waiting' ? WORDS_EVERY_MS : LOOK_EVERY_MS
}
