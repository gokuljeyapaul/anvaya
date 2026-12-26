import type { Child, ChildId, ChildStory, TurnId } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Kept } from './looking'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'
import { createPlayer, whyNoSound } from './player'
import type { Address, PlayerState, Sound } from './player'
import { together } from './together'
import { isStillWorking, untilReady } from './until-ready'

/**
 * `not_for_children`: only a story told by voice, by somebody the family has recognised, and judged gentle can go there.
 * `look_again`: it has changed meanwhile, and what is shown now is the new one.
 */
export type PreviewTrouble = 'title' | 'not_for_children' | 'look_again' | PageTrouble

interface Busy {
  child: Child
  isBusy: boolean
  /** While `isBusy`: its sound is being made ready. Say so, and it goes on by itself. */
  gettingReady?: true
  trouble: PreviewTrouble | null
}

export type PreviewState =
  | { show: 'loading' }
  | { show: PageTrouble }
  /** The parent gives it a title for the child. It begins with the one from the shelf, or empty. */
  | ({ show: 'title'; title: string } & Busy)
  /** Exactly what the child gets. Until they have `heard` all of it, `put` does nothing. */
  | ({ show: 'preview'; story: ChildStory; heard: boolean; sound: PlayerState } & Busy)
  | { show: 'on_shelf'; child: Child; title: string }

export interface PreviewFlow extends Flow<PreviewState> {
  open: () => Promise<void>
  close: () => void
  look: (title: string) => Promise<void>
  /** Back to the title. */
  retitle: () => void
  play: () => Promise<void>
  quiet: () => void
  put: () => Promise<void>
  kept: Pick<Kept, 'look'>
}

interface PreviewNeeds {
  call: Call
  sound: () => Sound
  childId: ChildId
  turnId: TurnId
}

const troubleOf = (error: Refused): PreviewTrouble =>
  error === 'not_for_children' || error === 'look_again' ? error : troubleWith(error)

/** A parent looks at a story exactly as their child would get it, and then puts it on the shelf. */
export function createPreview({ call, sound, childId, turnId }: PreviewNeeds): PreviewFlow {
  const state = hold<PreviewState>({ show: 'loading' })
  const player = createPlayer(sound)
  /** Says what was seen. */
  let mark = ''
  let latest = 0
  player.watch(() => {
    const now = state.now()
    if (now.show === 'preview') state.set({ ...now, sound: player.now() })
  })

  const change = (more: Partial<Pick<Busy, 'isBusy' | 'trouble'>>) => {
    const now = state.now()
    if (now.show === 'title' || now.show === 'preview') state.set({ ...now, ...more })
  }

  async function open(): Promise<void> {
    const before = state.now().show
    if (before === 'title' || before === 'preview' || before === 'on_shelf') return
    state.set({ show: 'loading' })
    const all = await together(call('seeChild', { childId }), call('seeShelf', { childId }))
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    const [child, { items }] = all.data
    const title = items.find((one) => one.turnId === turnId)?.title ?? ''
    state.set({ show: 'title', child, title, isBusy: false, trouble: null })
  }

  const ask = (title: string) => call('previewForChild', { childId, turnId, title })

  function show(child: Child, seen: { story: ChildStory; mark: string }, trouble: PreviewTrouble | null): void {
    ;({ mark } = seen)
    state.set({
      ...{ show: 'preview', child, story: seen.story, heard: false, sound: player.now() },
      ...{ isBusy: false, trouble },
    })
  }

  /** Its address lasts for minutes. If it isn't the same story any more, they begin again with the new one. */
  async function address(): Promise<Address> {
    const now = state.now()
    if (now.show !== 'preview') return { why: 'failed' }
    if (new Date(now.story.expiresAt).getTime() > Date.now()) return { url: now.story.url }
    const again = await ask(now.story.title)
    if (!again.ok) return { why: whyNoSound(again.error) }
    if (again.data.mark === mark) state.set({ ...now, story: again.data.story })
    else show(now.child, again.data, 'look_again')
    return { url: again.data.story.url }
  }

  /** It is somebody else's story, and they may just have taken it back. */
  async function isStillThere(): Promise<void> {
    const before = state.now()
    if (before.show !== 'preview' || before.isBusy) return
    const again = await ask(before.story.title)
    const now = state.now()
    if (now.show !== 'preview' || now.isBusy) return
    if (again.ok) {
      if (again.data.mark !== mark) show(now.child, again.data, 'look_again')
      return
    }
    player.forget()
    state.set({ show: again.error === 'not_for_children' ? 'not_found' : troubleWith(again.error) })
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      latest += 1
      player.forget()
    },
    kept: {
      look(isLess) {
        if (isLess) void isStillThere()
      },
    },
    async look(typed) {
      const before = state.now()
      if (before.show !== 'title' || before.isBusy) return
      const title = NewName.safeParse(typed)
      state.set({ ...before, title: typed, isBusy: title.success, trouble: title.success ? null : 'title' })
      if (!title.success) return
      const mine = (latest += 1)
      const seen = await untilReady(() => ask(title.data), {
        isNotYet: isStillWorking,
        goesOn: () => mine === latest,
        notYet: () => {
          state.set({ ...before, title: typed, isBusy: true, trouble: null, gettingReady: true })
        },
      })
      if (!seen) return
      if (seen.ok) show(before.child, seen.data, null)
      else state.set({ ...before, title: typed, isBusy: false, trouble: troubleOf(seen.error) })
    },
    retitle() {
      const now = state.now()
      if (now.show !== 'preview' || now.isBusy) return
      player.forget()
      state.set({ show: 'title', child: now.child, title: now.story.title, isBusy: false, trouble: null })
    },
    async play() {
      const played = await player.play('story', address)
      const now = state.now()
      if (played === 'ended' && now.show === 'preview') state.set({ ...now, heard: true, trouble: null })
    },
    quiet: player.stop,
    async put() {
      const before = state.now()
      if (before.show !== 'preview' || !before.heard || before.isBusy) return
      const { child, story } = before
      player.stop()
      change({ isBusy: true, trouble: null })
      const done = await call('putOnShelf', { childId, turnId, title: story.title, mark })
      if (done.ok) {
        state.set({ show: 'on_shelf', child, title: story.title })
        return
      }
      const again = done.error === 'look_again' ? await ask(story.title) : null
      if (again?.ok) show(child, again.data, 'look_again')
      else change({ isBusy: false, trouble: troubleOf(again ? again.error : done.error) })
    },
  }
}
