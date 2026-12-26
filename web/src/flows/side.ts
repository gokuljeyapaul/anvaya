import type { Check, Member, Thread, ThreadId, Turn } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { PutFile } from '../recording/outbox'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'
import { createPlayer } from './player'
import type { PlayerState, Sound } from './player'
import { createRecorder } from './recorder'
import type { Listen, RecorderState } from './recorder'
import { together } from './together'
import { createUploads } from './upload'

/** Why a side hasn't gone. What they recorded or typed is still there. */
export type SideTrouble =
  | 'offline'
  /** Let them sign in on top of this page, then `send` again. */
  | 'signed_out'
  /** They haven't agreed yet that what they share is checked first. Say it, then `agree`. */
  | 'check_needed'
  /** The circle can't hear a story there, or not any more. */
  | 'no_story_yet'
  /** They have added as many here as one may. Deleting one makes room. */
  | 'sides_full'
  | 'too_many_files'
  | 'storage_full'
  | 'too_long'
  | 'failed'

const TROUBLE: Partial<Record<Refused, SideTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  check_needed: 'check_needed',
  no_story_yet: 'no_story_yet',
  not_found: 'no_story_yet',
  sides_full: 'sides_full',
  too_many_files: 'too_many_files',
  storage_full: 'storage_full',
  too_long_to_share: 'too_long',
}
const troubleOf = (error: Refused): SideTrouble => TROUBLE[error] ?? 'failed'

export type SideState =
  | { show: 'loading' }
  | { show: PageTrouble }
  | {
      show: 'writing'
      /** The one that a side is added to. */
      thread: Thread
      members: Member[]
      /** Typed instead of spoken. What was spoken goes first. */
      words: string
      recorder: RecorderState
      secondsAllowed: number
      /** "May Anvaya write this down?" Null until they have answered, and asked only for a recording while `mayAskAi`. */
      aiAllowed: boolean | null
      mayAskAi: boolean
      /** AI thinks so. Offer both, `sendHere` and `sendAsItsOwn`, and never stand in the way. */
      soundsLikeItsOwn: boolean
      sending: boolean
      trouble: SideTrouble | null
      /** `what` is `mine`. */
      sound: PlayerState
    }
  /** `check` is why nobody else can hear it yet. Null when they can. */
  | { show: 'sent'; threadId: ThreadId; check: Check | null; isItsOwn: boolean }

export interface SideFlow extends Flow<SideState> {
  open: () => Promise<void>
  close: () => void
  write: (words: string) => void
  record: () => Promise<void>
  stop: () => Promise<void>
  playBack: () => void
  quiet: () => void
  recordAgain: () => void
  allowAi: (allowed: boolean) => void
  /** Something typed may get the hint first. Then it hasn't gone yet. */
  send: () => Promise<void>
  sendHere: () => Promise<void>
  sendAsItsOwn: () => Promise<void>
  agree: () => Promise<void>
}

export interface SideNeeds {
  call: Call
  threadId: ThreadId
  put: PutFile
  listen: Listen
  sound: () => Sound
}

type Writing = Extract<SideState, { show: 'writing' }>
type Wish = 'ask_first' | 'here' | 'its_own'

export function createSide({ call, threadId, put, listen, sound }: SideNeeds): SideFlow {
  const state = hold<SideState>({ show: 'loading' })
  const uploads = createUploads(call, put)
  const player = createPlayer(sound)
  let secondsAllowed = 0
  const recorder = createRecorder(() => secondsAllowed, listen)
  let watching: (() => void)[] = []
  let wish: Wish = 'ask_first'

  const change = (more: Partial<Omit<Writing, 'show'>>) => {
    const before = state.now()
    if (before.show === 'writing') state.set({ ...before, ...more })
  }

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
    const { show } = state.now()
    if (show !== 'writing' && show !== 'sent') await (loading ??= load().finally(() => (loading = null)))
  }

  async function load(): Promise<void> {
    state.set({ show: 'loading' })
    const all = await together(call('seeThread', { threadId }), call('seeLimits', {}), call('seeConsents', {}))
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    const [thread, limits, consents] = all.data
    secondsAllowed = limits.storySeconds
    const circle = await call('seeCircle', { circleId: thread.circleId })
    const answered = consents.items.find(({ kind }) => kind === 'ai_processing')
    state.set({
      ...{ show: 'writing', thread, members: circle.ok ? circle.data.members : [], words: '', secondsAllowed },
      ...{ recorder: recorder.now(), sound: player.now(), aiAllowed: answered?.granted ?? null, mayAskAi: !answered },
      ...{ soundsLikeItsOwn: false, sending: false, trouble: null },
    })
  }

  async function send(how: Wish): Promise<void> {
    const now = state.now()
    if (now.show !== 'writing' || now.sending || !isReadyToAdd(now)) return
    wish = how
    player.stop()
    change({ sending: true, trouble: null })
    if (how === 'ask_first' && (await soundsLikeItsOwn(now))) {
      change({ sending: false, soundsLikeItsOwn: true })
      return
    }
    const added = await deliver(now)
    if (added.ok) await showSent(added.data)
    else change({ sending: false, trouble: troubleOf(added.error) })
  }

  /** Only for what was typed. No answer is no hint. */
  async function soundsLikeItsOwn({ recorder: heard, words }: Writing): Promise<boolean> {
    if (heard.is === 'recorded') return false
    const hint = await call('seeSideHint', { threadId, text: words.trim() })
    return hint.ok && hint.data.soundsLikeItsOwn
  }

  async function deliver({ recorder: heard, words, aiAllowed, mayAskAi }: Writing): Promise<Result<Turn>> {
    if (heard.is !== 'recorded') return call('addSide', { threadId, said: { kind: 'text', text: words.trim() } })
    // It goes first, because a recording that arrives before a yes is never written down.
    if (mayAskAi && aiAllowed !== null) {
      const said = await call('setConsent', { kind: 'ai_processing', granted: aiAllowed })
      if (!said.ok) return said
    }
    return uploads.use(heard.recording, (audioId) => call('addSide', { threadId, said: { kind: 'audio', audioId } }))
  }

  async function showSent({ threadId: mine, check }: Turn): Promise<void> {
    const left = wish === 'its_own' ? await call('leaveGathering', { threadId: mine }) : null
    state.set({ show: 'sent', threadId: mine, check: check ?? null, isItsOwn: left?.ok ?? false })
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      recorder.close()
      player.stop()
      for (const leave of watching.splice(0)) leave()
    },
    write(words) {
      change({ words, soundsLikeItsOwn: false })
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
    allowAi(aiAllowed) {
      change({ aiAllowed })
    },
    send: () => send('ask_first'),
    sendHere: () => send('here'),
    sendAsItsOwn: () => send('its_own'),
    async agree() {
      const agreed = await call('agree', {})
      if (agreed.ok) await send(wish)
      else change({ trouble: troubleOf(agreed.error) })
    },
  }
}

/** A recording also needs their yes or no to AI. */
export const isReadyToAdd = ({ recorder, words, aiAllowed }: Pick<Writing, 'recorder' | 'words' | 'aiAllowed'>) =>
  recorder.is === 'recorded' ? aiAllowed !== null : recorder.is !== 'recording' && words.trim() !== ''
