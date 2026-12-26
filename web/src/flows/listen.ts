import type { Member, PersonId, Thread, ThreadId, Turn, TurnId, Understanding } from '@anvaya/shared'
import type { Call } from '../api/client'
import { captionsOf } from './captions'
import type { Caption } from './captions'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble } from './page'
import { createPlayer, whyNoSound } from './player'
import type { PlayerState, Sound } from './player'
import { together } from './together'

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
}

export type ListenState =
  | { show: 'loading' }
  | { show: PageTrouble }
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
}

const WORDS_EVERY_MS = 3000
const STORY_EVERY_MS = 15_000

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
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopWatching: (() => void) | null = null
  let latest = 0
  const played = new Set<TurnId>()
  /** The last turn when nothing here was new any more. */
  let readUpTo: TurnId | null = null

  async function open(): Promise<void> {
    clearTimeout(timer)
    stopWatching ??= player.watch(() => {
      const before = state.now()
      if (before.show === 'story' || before.show === 'no_story_yet') state.set({ ...before, sound: player.now() })
    })
    const mine = (latest += 1)
    const isShowing = 'thread' in state.now()
    if (!isShowing) state.set({ show: 'loading' })
    const seen = await together(call('seeProfile', {}), call('seeThread', { threadId }))
    if (mine !== latest) return
    if (seen.ok) {
      const [me, thread] = seen.data
      // Nothing waits for names: without them, everybody has their own.
      const circle = await call('seeCircle', { circleId: thread.circleId })
      if (mine !== latest) return
      if (circle.ok) ({ members } = circle.data)
      show(me.id, thread)
      void markRead(me.id, thread)
    } else refused(troubleWith(seen.error), isShowing)
    const wait = waitFor(state.now())
    if (wait !== null) timer = setTimeout(() => void open(), wait)
  }

  /** What they are looking at is better than nothing, unless it isn't theirs any more. */
  function refused(trouble: PageTrouble, isShowing: boolean): void {
    if (!isShowing || trouble === 'signed_out' || trouble === 'not_found') state.set({ show: trouble })
  }

  /** What was typed is seen when it is shown, and what was spoken when it has played to its end. */
  async function markRead(me: PersonId, { turns, teller }: Thread): Promise<void> {
    const last = turns.at(-1)
    // A question to them stays new until they have answered it.
    const isTheirTurn = teller.personId === me && !turns.some(({ kind }) => kind === 'story')
    if (!last || isTheirTurn || last.id === readUpTo) return
    const news = await call('seeNews', { limit: 50 })
    if (!news.ok) return
    const unheard = news.data.items.filter((item) => item.threadId === threadId)
    const needsPlaying = (id: TurnId) => !played.has(id) && turns.find((turn) => turn.id === id)?.hasAudio !== false
    if (unheard.some(({ turnId }) => needsPlaying(turnId))) return
    readUpTo = last.id
    // The first is the last to have reached them.
    const [newest] = unheard
    if (newest) await call('markHeard', { threadId, turnId: newest.turnId })
  }

  function show(me: PersonId, thread: Thread): void {
    const question = thread.turns.find(({ kind }) => kind === 'question') ?? null
    const story = thread.turns.find(({ kind }) => kind === 'story')
    const seen = { me, members, thread, question, sound: player.now() }
    if (!story) {
      state.set({ ...seen, show: 'no_story_yet' })
      return
    }
    state.set({
      ...{ ...seen, show: 'story', story, words: wordsOf(story) },
      replies: thread.turns.filter(({ kind }) => kind === 'reply'),
      nextQuestion: story.understanding?.nextQuestion ?? null,
      mayConfirm: !story.speakerConfirmed && thread.askedBy.personId === me,
      ...{ confirming: false, trouble: null },
    })
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      latest += 1
      clearTimeout(timer)
      player.stop()
      stopWatching?.()
      stopWatching = null
    },
    async play(turnId) {
      const how = await player.play(turnId, async () => {
        const address = await call('play', { turnId })
        return address.ok ? { url: address.data.url } : { why: whyNoSound(address.error) }
      })
      const now = state.now()
      if (how !== 'ended' || !('thread' in now)) return
      played.add(turnId)
      if (now.show !== 'story' || now.story.id !== turnId) {
        await markRead(now.me, now.thread)
        return
      }
      const last = now.thread.turns.at(-1) ?? now.story
      await call('markHeard', { threadId, turnId: last.id })
    },
    quiet: player.stop,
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

function wordsOf({ understanding }: Turn): Words {
  if (!understanding) return { is: 'not_allowed' }
  if (understanding.status !== 'ready') return { is: understanding.status }
  const language = understanding.transcript?.language ?? ''
  return { is: 'ready', language, lines: captionsOf(understanding) }
}

/** What isn't there yet is asked for again. Null when nothing more will come by itself. */
function waitFor(state: ListenState): number | null {
  if (state.show === 'no_story_yet') return STORY_EVERY_MS
  return state.show === 'story' && state.words.is === 'waiting' ? WORDS_EVERY_MS : null
}
