import type { Circle, CircleId, Letter, LetterId, Member, Memory } from '@anvaya/shared'
import type { Post, Profile, RequestInput, Sharing } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { createChangeDrafts } from './change-draft'
import type { ChangeDraft } from './change-draft'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import type { Kept } from './looking'
import { createPage } from './page'
import type { PageState, Refused } from './page'
import { createSharing } from './sharing'
import type { Showable } from './sharing'
import { together } from './together'
import { createTranslation } from './translation'
import type { TranslationState } from './translation'
import { stoppedAs } from './waiting'
import type { Stopped } from './waiting'

/** What has a page of its own. A question or story has `useListen`. */
export type Which = Showable | { kind: 'letter'; id: LetterId }
export type Thing =
  { kind: 'post'; post: Post } | { kind: 'letter'; letter: Letter } | { kind: 'memory'; memory: Memory }

/** Nothing changed then. `landed`: a letter can't be taken back any more. `left_circle`: take it out of the circles they left. */
export type ChangeTrouble =
  | 'offline'
  | 'signed_out'
  | 'landed'
  | 'left_circle'
  | 'taken_out'
  | 'check_needed'
  | 'too_long'
  | 'look_again'
  /** The child isn't allowed everywhere that this is shared: `useChildCircles`, or for another child. */
  | 'child_not_allowed'
  | 'failed'
export type Doing =
  | { is: 'nothing' | 'working' }
  | { is: 'refused'; why: ChangeTrouble }
  /** All of it, by `takeAway`. */
  | { is: 'taken_away'; how: Stopped }
  /** Out of this one circle, by `share` with null. */
  | { is: 'stopped'; circleId: CircleId; how: Stopped }

export interface ThingPage {
  me: Profile
  circles: Circle[]
  /** Of all their circles, for `nameIn`. */
  members: Member[]
  thing: Thing
  doing: Doing
  /** What they are changing their own post to, from `beginChange` on. Null when they aren't. */
  draft: ChangeDraft | null
  /** Of a letter. Made by AI: say so, and leave the letter itself beside it. */
  translation: TranslationState
}

export interface ThingFlow extends Flow<PageState<ThingPage>> {
  open: () => Promise<void>
  close: () => void
  /** Of their own post. What is left out stays as it is. Says whether it worked. */
  change: (what: Omit<RequestInput<'changePost'>, 'postId'>) => Promise<boolean>
  /**
   * Begins with what is there now. What they type is in `draft`, and stays there while the page is covered or they sign in
   * anew, so never keep it in the page.
   */
  beginChange: () => void
  write: (part: Partial<ChangeDraft>) => void
  forgetChange: () => void
  /** Says whether it worked. Only then the draft goes, but for what they typed meanwhile. */
  saveChange: () => Promise<boolean>
  /** Deletes their post, takes back a letter that hasn't landed, or removes their own copy of one that has. */
  takeAway: () => Promise<void>
  /** Who would see their own post or memory in one more circle, and when. Show it, and only then ask for their yes. */
  lookAtSharing: (circleId: CircleId) => Promise<Sharing | null>
  /**
   * Their own post or memory, in one more circle with the `mark` of what they said yes to, or in one less with null. After
   * `look_again` show them anew who would see it.
   */
  share: (circleId: CircleId, mark: string | null) => Promise<void>
  /** Asks AI for the letter in the reader's own language. */
  translate: () => Promise<void>
  kept: Kept
}

const TROUBLE: Partial<Record<Refused, ChangeTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  letter_landed: 'landed',
  left_circle: 'left_circle',
  taken_out: 'taken_out',
  check_needed: 'check_needed',
  too_long_to_share: 'too_long',
  look_again: 'look_again',
  child_not_allowed_here: 'child_not_allowed',
}

const made = <T>(result: Result<T>, make: (data: T) => Thing): Result<Thing> =>
  result.ok ? { ok: true, data: make(result.data) } : result

async function load(call: Call, which: Which): Promise<Result<Thing>> {
  switch (which.kind) {
    case 'post':
      return made(await call('seePost', { postId: which.id }), (post) => ({ kind: 'post', post }))
    case 'letter':
      return made(await call('seeLetter', { letterId: which.id }), (letter) => ({ kind: 'letter', letter }))
    case 'memory':
      return made(await call('seeMemory', { memoryId: which.id }), (memory) => ({ kind: 'memory', memory }))
  }
}

/** Until it has landed for somebody, and only for whoever sent it. */
export const canTakeBack = ({ deliveries }: Pick<Letter, 'deliveries'>): boolean =>
  deliveries?.every(({ status }) => status === 'on_its_way' || status === 'waits_for_you') ?? false

const nothing = (): Doing => ({ is: 'nothing' })

/** When it opens in that circle, or null when it is open there. */
function waitIn(state: PageState<{ thing: Thing }>, circleId: CircleId): string | null {
  if (state.show !== 'ready' || state.data.thing.kind === 'letter') return null
  const { thing } = state.data
  const { waits = [] } = thing.kind === 'post' ? thing.post : thing.memory
  return waits.find((wait) => wait.circleId === circleId)?.opensAt ?? null
}

export function createThing(call: Call, which: Which, everyMs?: number): ThingFlow {
  let isOpen = false
  let wasSeen = false
  const doing = hold<Doing>({ is: 'nothing' })
  const translation = createTranslation(call)
  const sharing = createSharing(call)
  const drafts = createChangeDrafts()
  const page = createPage(async () => {
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), load(call, which))
    if (!all.ok) return all
    const [me, { items: circles }, thing] = all.data
    if (isOpen) void markSeen()
    return { ok: true, data: { me, circles, members: circles.flatMap(({ members }) => members), thing } }
  }, everyMs)

  /** So that it isn't new any more. If that doesn't arrive, the next look says it again. Nobody else is ever told. */
  async function markSeen(): Promise<void> {
    if (wasSeen) return
    wasSeen = true
    wasSeen = (await call('markSeen', { what: which })).ok
  }

  function now(): PageState<ThingPage> {
    const state = page.now()
    if (state.show !== 'ready') return state
    const { data } = state
    return {
      show: 'ready',
      data: { ...data, doing: doing.now(), draft: drafts.of(data), translation: translation.now() },
    }
  }
  const state = madeOf([page, doing, drafts, translation], now)
  const seenNow = () => {
    const seen = page.now()
    return seen.show === 'ready' ? seen.data : null
  }

  async function does(what: () => Promise<Result<unknown>>, after: () => Doing) {
    if (doing.now().is === 'working') return false
    doing.set({ is: 'working' })
    const done = await what()
    const next: Doing = done.ok ? after() : { is: 'refused', why: TROUBLE[done.error] ?? 'failed' }
    // It has to be the new one that they see next. At `not_found` it may be gone, and then the page says so.
    if (isOpen && next.is !== 'taken_away' && (done.ok || done.error === 'not_found')) await page.open()
    doing.set(next)
    return done.ok
  }

  function removal(thing: Thing): Promise<Result<unknown>> | null {
    if (thing.kind === 'post') return call('deletePost', { postId: thing.post.id })
    if (thing.kind === 'memory') return null
    const { letter } = thing
    const { id: letterId } = letter
    return canTakeBack(letter) ? call('takeBackLetter', { letterId }) : call('removeLetter', { letterId })
  }

  async function change(what: Omit<RequestInput<'changePost'>, 'postId'>): Promise<boolean> {
    if (which.kind !== 'post') return false
    return does(() => call('changePost', { postId: which.id, ...what }), nothing)
  }

  /** They may be writing in it, and nobody else can take it from them. */
  function isTheirs(): boolean {
    const seen = page.now()
    if (seen.show !== 'ready' || seen.data.thing.kind === 'letter') return false
    const { me, thing } = seen.data
    return (thing.kind === 'post' ? thing.post.author : thing.memory.owner).personId === me.id
  }

  return {
    now: state.now,
    watch: state.watch,
    kept: {
      ...page.kept,
      look(isLess) {
        page.kept.look(isLess && !isTheirs())
      },
      cover() {
        if (!isTheirs()) page.kept.cover()
      },
    },
    open() {
      isOpen = true
      return page.open()
    },
    close() {
      isOpen = false
      page.close()
      translation.close()
    },
    change,
    beginChange() {
      drafts.begin(seenNow())
    },
    write: drafts.write,
    forgetChange: drafts.forget,
    async saveChange() {
      const sending = drafts.toSend(seenNow())
      if (!sending || !(await change(sending.what))) return false
      sending.arrived()
      return true
    },
    async takeAway() {
      const seen = page.now()
      if (seen.show !== 'ready' || doing.now().is === 'working') return
      const going = removal(seen.data.thing)
      if (!going) return
      const { thing } = seen.data
      const opensAt = thing.kind === 'letter' ? thing.letter.opensAt : null
      // Looking again would say that it is not found.
      page.close()
      const isGone = await does(
        () => going,
        () => ({ is: 'taken_away', how: stoppedAs(opensAt) }),
      )
      if (!isGone && isOpen) await page.open()
    },
    async lookAtSharing(circleId) {
      if (which.kind === 'letter') return null
      const seen = await sharing.look(which, circleId)
      if (!seen.ok) doing.set({ is: 'refused', why: TROUBLE[seen.error] ?? 'failed' })
      return seen.ok ? seen.data : null
    },
    async share(circleId, mark) {
      if (which.kind === 'letter') return
      const opensAt = waitIn(page.now(), circleId)
      const show = () => sharing.show(which, circleId, mark)
      await does(show, mark === null ? () => ({ is: 'stopped', circleId, how: stoppedAs(opensAt) }) : nothing)
    },
    async translate() {
      const seen = page.now()
      if (which.kind === 'letter' && seen.show === 'ready') await translation.ask(which.id, seen.data.me.language)
    },
  }
}
