import type { ChildId, ChildStory, ChildStoryCard, RequestInput, TurnId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'
import type { Passkeys } from './passkeys'
import { createPlayer, whyNoSound } from './player'
import type { Address, PlayerState, Sound } from './player'
import { together } from './together'
import { isStillWorking, untilReady } from './until-ready'

export type LeaveTrouble = 'wrong' | 'too_many_tries' | 'no_passkey' | PageTrouble

export type ChildViewState =
  | { show: 'loading' }
  | { show: PageTrouble }
  /** `failed`: the last story didn't open. `gettingReady`: this one is being made ready, and opens by itself. */
  | { show: 'shelf'; name: string; stories: ChildStoryCard[]; failed: boolean; gettingReady?: TurnId }
  /** Nothing plays until they tap. After it, nothing else begins and nothing is suggested. */
  | { show: 'story'; story: ChildStory; sound: PlayerState }
  /** For the adult, who may have a password, a passkey or both. This phone doesn't say which. */
  | { show: 'leaving'; canPasskey: boolean; isBusy: boolean; trouble: LeaveTrouble | null }
  | { show: 'left' }

export interface ChildViewFlow extends Flow<ChildViewState> {
  open: () => Promise<void>
  close: () => void
  look: (turnId: TurnId) => Promise<void>
  /** To the shelf. */
  back: () => void
  play: () => Promise<void>
  quiet: () => void
  leave: () => Promise<void>
  /** Back to the stories, when it was the child who tapped. */
  stay: () => void
  withPassword: (password: string) => Promise<void>
  withPasskey: () => Promise<void>
}

interface ChildViewNeeds {
  call: Call
  sound: () => Sound
  passkeys: Passkeys
}

const LOOK_EVERY_MS = 10_000

const LEAVE_TROUBLE: Partial<Record<Refused, LeaveTrouble>> = {
  wrong_credentials: 'wrong',
  too_many_tries: 'too_many_tries',
}

/** All that a child can do on a phone in their hand. */
export function createChildView({ call, sound, passkeys }: ChildViewNeeds): ChildViewFlow {
  const state = hold<ChildViewState>({ show: 'loading' })
  const player = createPlayer(sound)
  let name = ''
  let stories: ChildStoryCard[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Which look at the shelf is the last, so that an old answer changes nothing. */
  let latest = 0
  /** The same for what they tapped. */
  let tapped = 0
  player.watch(() => {
    const now = state.now()
    if (now.show === 'story') state.set({ ...now, sound: player.now() })
  })

  function shelf(failed = false): void {
    state.set({ show: 'shelf', name, stories, failed })
  }

  function stop(): void {
    latest += 1
    clearTimeout(timer)
  }

  /** What a parent has taken away goes from the phone too, even while it plays. */
  async function lookAgain(): Promise<void> {
    stop()
    const mine = latest
    const seen = await call('seeChildStories', {})
    if (mine !== latest) return
    if (seen.ok) {
      stories = seen.data.items
      const now = state.now()
      if (now.show === 'shelf') state.set({ ...now, stories })
      if (now.show === 'story' && !stories.some(({ turnId }) => turnId === now.story.turnId)) back()
    }
    timer = setTimeout(() => void lookAgain(), LOOK_EVERY_MS)
  }

  function back(): void {
    shelf()
    player.forget()
  }

  async function open(): Promise<void> {
    stop()
    const mine = latest
    if (state.now().show !== 'shelf') state.set({ show: 'loading' })
    const all = await together(call('seeChildView', {}), call('seeChildStories', {}))
    if (mine !== latest) return
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    name = all.data[0].name
    stories = all.data[1].items
    shelf()
    timer = setTimeout(() => void lookAgain(), LOOK_EVERY_MS)
  }

  async function address(): Promise<Address> {
    const now = state.now()
    if (now.show !== 'story') return { why: 'failed' }
    const { turnId, url, expiresAt } = now.story
    if (new Date(expiresAt).getTime() > Date.now()) return { url }
    const again = await call('seeChildStory', { turnId })
    if (!again.ok) return { why: whyNoSound(again.error) }
    const shown = state.now()
    if (shown.show === 'story') state.set({ ...shown, story: again.data })
    return { url: again.data.url }
  }

  const leaving = (more: { isBusy: boolean; trouble: LeaveTrouble | null }) => {
    const now = state.now()
    if (now.show === 'leaving') state.set({ ...now, ...more })
  }

  async function prove(ask: () => Promise<Result<unknown> | null>): Promise<void> {
    const before = state.now()
    if (before.show !== 'leaving' || before.isBusy) return
    leaving({ isBusy: true, trouble: null })
    const done = await ask()
    if (done?.ok) {
      stop()
      state.set({ show: 'left' })
      return
    }
    const trouble = done ? (LEAVE_TROUBLE[done.error] ?? troubleWith(done.error)) : 'no_passkey'
    leaving({ isBusy: false, trouble })
  }

  const leaveWith = (proof: RequestInput<'leaveChildView'>['proof']) => call('leaveChildView', { proof })

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      stop()
      tapped += 1
      player.forget()
    },
    async look(turnId) {
      if (state.now().show !== 'shelf') return
      const mine = (tapped += 1)
      const seen = await untilReady(() => call('seeChildStory', { turnId }), {
        isNotYet: isStillWorking,
        goesOn: () => mine === tapped && state.now().show === 'shelf',
        notYet: () => {
          state.set({ show: 'shelf', name, stories, failed: false, gettingReady: turnId })
        },
      })
      if (!seen) return
      if (seen.ok) {
        state.set({ show: 'story', story: seen.data, sound: player.now() })
        return
      }
      // It was taken away just now, and then the shelf says so by itself.
      const isGone = seen.error === 'not_found'
      shelf(!isGone)
      if (isGone) await lookAgain()
    },
    back() {
      if (state.now().show === 'story') back()
    },
    async play() {
      await player.play('story', address)
    },
    quiet: player.stop,
    async leave() {
      player.stop()
      const canPasskey = await passkeys.possible()
      const { show } = state.now()
      if (show === 'left' || show === 'leaving') return
      state.set({ show: 'leaving', canPasskey, isBusy: false, trouble: null })
    },
    stay() {
      const now = state.now()
      if (now.show !== 'leaving' || now.isBusy) return
      if (name === '') void open()
      else shelf()
    },
    withPassword: (password) => prove(() => leaveWith({ password })),
    withPasskey: () =>
      prove(async () => {
        const started = await call('startLeavingChildView', {})
        if (!started.ok) return started
        const passkey = await passkeys.use(started.data.options).catch(() => null)
        return passkey && leaveWith({ passkey })
      }),
  }
}

export interface HandOver {
  isBusy: boolean
  /** `way_in_needed`: without a password or a passkey nobody could leave again. Offer to add one, at `useWaysIn`. */
  trouble: 'way_in_needed' | PageTrouble | null
}

/** The parent gives the phone to their child. Say before it that leaving takes their password or passkey. */
export function createHandOver(call: Call, childId: ChildId): Flow<HandOver> & { give: () => Promise<void> } {
  const state = hold<HandOver>({ isBusy: false, trouble: null })
  return {
    now: state.now,
    watch: state.watch,
    async give() {
      if (state.now().isBusy) return
      state.set({ isBusy: true, trouble: null })
      const given = await call('openChildView', { childId })
      const why = given.ok ? null : given.error
      state.set({ isBusy: false, trouble: why === null || why === 'way_in_needed' ? why : troubleWith(why) })
    },
  }
}
