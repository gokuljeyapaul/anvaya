import type { ChildId, CircleId, MediaId, SafetyThing, ThreadId, TurnId } from '@anvaya/shared'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { startRecording } from '../recording/microphone'
import { createPhoneDrafts } from '../recording/phone-drafts'
import { createPutFile } from '../recording/put-file'
import { asSample } from '../recording/sample'
import { createAdmin } from './admin'
import { createAloud } from './aloud'
import { createAnswer } from './answer'
import { createAsk } from './ask'
import { askToShareOf } from './ask-to-share'
import type { AskNeeds } from './ask-state'
import { watchFront } from '../changes/true-page'
import type { Joining } from '../changes/true-page'
import { backend, call, childsPhone, keptTyping, truePage } from './backend'
import { createBlocking } from './blocking'
import { createChildPosts } from './child-posts'
import { createChildPhones } from './child-phones'
import { createChildView } from './child-view'
import { createChildCircles } from './child-circles'
import { createChild, createChildren } from './children'
import { createCircle } from './circle'
import { createDispute } from './dispute'
import { createFile } from './file'
import { createGathering } from './gathering'
import { createHandOver } from './hand-over'
import type { Flow } from './held'
import { createHome } from './home'
import { createInvite } from './invite'
import { createJoin } from './join'
import { createLettersOut } from './letters-out'
import { createListen } from './listen'
import { createMyVoice } from './my-voice'
import { createNewMemory } from './new-memory'
import { createForgotten, createNewPassword } from './new-password'
import { PAGE_WORDS } from './page-aloud'
import { PAGE_ADDRESSES } from './page-addresses'
import { browserPasskeys } from './passkeys'
import type { Sound } from './player'
import { takeSecret } from './private-link'
import { createMyTag } from './my-tag'
import { createParentRequests } from './parent-requests'
import { createPosting } from './posting'
import type { PostingNeeds } from './posting'
import { createPreview } from './preview'
import { createProfile } from './profile'
import { createReport, createReports } from './report'
import { createShelf } from './shelf'
import { createSide } from './side'
import { createSignIn } from './sign-in'
import { createSignUp } from './sign-up'
import { createSounds } from './sounds'
import { createStartCircle } from './start-circle'
import { createTell } from './tell'
import { createSuggestedIn } from './suggested-in'
import { createThing } from './thing'
import type { ThingFlow, Which } from './thing'
import { createTimeline } from './timeline'
import { createWaysIn } from './ways-in'

/** An answer from Appa shows by itself, without a notification. */
const NEWS_EVERY_MS = 10_000

const phone = {
  put: createPutFile(),
  listen: startRecording,
  sound: (): Sound => new Audio(),
}

type Screen<S> = Flow<S> & { open?: () => Promise<void>; close?: () => void; kept?: Joining }

let isWatched = false
/** Only once somebody opens something, because only then there is a page. */
function keepTrue(kept: Joining | undefined): () => void {
  if (!isWatched) watchFront(truePage)
  isWatched = true
  return kept ? truePage.join(kept) : () => undefined
}

/**
 * Makes a flow once, opens it with the screen, and closes it with the screen. What it was made with never changes, so
 * give the screen a `key` when it shows another thread, circle or link.
 */
function useFlow<S, F extends Screen<S>>(make: () => F & Flow<S>): [S, F] {
  const [flow] = useState(make)
  const state = useSyncExternalStore(flow.watch, flow.now)
  useEffect(() => {
    const leave = keepTrue(flow.kept)
    void flow.open?.()
    return () => {
      leave()
      flow.close?.()
    }
  }, [flow])
  return [state, flow]
}

/**
 * `useState` for what somebody types or chooses on a page that others' things are on. Such a page is covered after a
 * minute without a connection, and then this is still there when it comes back. Never for a password, or for a yes.
 */
export function useKept<T>(name: string, start: T): [T, (value: T) => void] {
  const [value, setValue] = useState(() => keptTyping.of(name, start))
  const keep = (next: T) => {
    keptTyping.keep(name, next)
    setValue(next)
  }
  return [value, keep]
}

export const useSignIn = () => useFlow(() => createSignIn(call, browserPasskeys))
export const useSignUp = () => useFlow(() => createSignUp(call, browserPasskeys))
export const useForgotten = () => useFlow(() => createForgotten(call))
/** With `useSecret()`. Give the screen the secret as its `key`. */
export const useNewPassword = (secret: string | null) => useFlow(() => createNewPassword(call, secret))
export const useLettersOut = () => useFlow(() => createLettersOut(call))
export const useProfile = () => useFlow(() => createProfile(call))
export const useWaysIn = () => useFlow(() => createWaysIn(call, browserPasskeys))
/** "Something is wrong here". Give the screen a `key` with the id. */
export const useReport = (what: SafetyThing) => useFlow(() => createReport(call, what))
export const useReports = () => useFlow(() => createReports(call))
export const useBlocking = () => useFlow(() => createBlocking(call))
export const useDispute = (what: SafetyThing) => useFlow(() => createDispute(call, what))
export const useStartCircle = () => useFlow(() => createStartCircle(call))
export const useInvite = (circleId: CircleId) => useFlow(() => createInvite({ call, circleId }))
export const useHome = () => useFlow(() => createHome(call, NEWS_EVERY_MS))
export const useCircle = (circleId: CircleId) => useFlow(() => createCircle({ call, circleId, everyMs: NEWS_EVERY_MS }))
/** The children they look after, and making a profile. Nobody else sees them. */
export const useChildren = () => useFlow(() => createChildren(call))
export const useChild = (childId: ChildId) => useFlow(() => createChild(call, childId))
/** What they shared for one child. */
/** Where a child is allowed, and the other parent. */
export const useChildCircles = (childId: ChildId) => useFlow(() => createChildCircles(call, childId, NEWS_EVERY_MS))
export const useParentRequests = () => useFlow(() => createParentRequests(call))
/** Who they are in one circle. */
export const useMyTag = (circleId: CircleId) => useFlow(() => createMyTag(call, circleId))
/** For right after joining. */
export const useSuggestedIn = () => useFlow(() => createSuggestedIn(call))
export const useChildPosts = (childId: ChildId) => useFlow(() => createChildPosts(call, childId))
/** The stories a child finds, as their adult sees them. */
export const useShelf = (childId: ChildId) => useFlow(() => createShelf(call, childId))
export const usePreview = (childId: ChildId, turnId: TurnId) =>
  useFlow(() => createPreview({ call, sound: phone.sound, childId, turnId }))
/** Whether a child holds this phone. Then show only `useChildView`, whatever the address is. */
export const useChildsPhone = () => useSyncExternalStore(childsPhone.watch, childsPhone.now)
export const useChildView = () =>
  useFlow(() => createChildView({ call, sound: phone.sound, passkeys: browserPasskeys }))
export const useHandOver = (childId: ChildId) => useFlow(() => createHandOver(call, childId))
/** Which of a parent's own phones are in this child's view, and ending that from here. */
export const useChildPhones = (childId: ChildId) => useFlow(() => createChildPhones(call, childId, NEWS_EVERY_MS))
export const useTimeline = () => useFlow(() => createTimeline({ call, everyMs: NEWS_EVERY_MS }))
export const useNewMemory = () => useFlow(() => createNewMemory({ call, put: phone.put }))
export const useMyVoice = () => useFlow(() => createMyVoice({ call, ...phone, asSample }))
export const useAloud = (circleId: CircleId) =>
  useFlow(() => createAloud({ call, circleId, sound: phone.sound, everyMs: NEWS_EVERY_MS }))
export const useThing = (which: Which) => useFlow(() => createThing(call, which, NEWS_EVERY_MS))
/** What has to be asked before something of their own goes to a circle, or comes back from it. */
export const useAskToShare = (flow: ThingFlow) => useFlow(() => askToShareOf(flow))
export const usePosting = (start?: PostingNeeds['start']) =>
  useFlow(() => createPosting({ call, ...phone, ...(start && { start }) }))
/** A picture or a film. Give what shows it a `key` with its id. */
export const useFile = (mediaId: MediaId) => useFlow(() => createFile(call, mediaId))
/** One for each page, so that only one voice plays at a time. */
export const useSounds = () => useFlow(() => createSounds(call, phone.sound))
export const useAsk = (start?: AskNeeds['start']) =>
  useFlow(() => createAsk({ call, ...phone, ...(start && { start }) }))
export const useListen = (threadId: ThreadId) => useFlow(() => createListen({ call, threadId, sound: phone.sound }))
/** Any thread of a gathering. */
export const useGathering = (threadId: ThreadId) =>
  useFlow(() => createGathering({ call, threadId, sound: phone.sound }))
export const useSide = (threadId: ThreadId) => useFlow(() => createSide({ call, threadId, ...phone }))
export const useTell = (threadId: ThreadId) =>
  useFlow(() => createTell({ call, threadId, drafts: createPhoneDrafts(), ...phone }))

/** The secret of the private link or invitation that opened this page. Null without one. */
export function useSecret(): string | null {
  const [secret, setSecret] = useState(() => takeSecret(window))
  useEffect(() => {
    // Another link, opened in the same tab.
    const look = () => {
      setSecret(takeSecret(window))
    }
    window.addEventListener('hashchange', look)
    return () => {
      window.removeEventListener('hashchange', look)
    }
  }, [])
  return secret
}

export const useAnswer = (secret: string) =>
  useFlow(() =>
    createAnswer({
      call: backend({ linkToken: secret }),
      secret,
      drafts: createPhoneDrafts(),
      pages: { words: PAGE_WORDS, addresses: PAGE_ADDRESSES },
      ...phone,
    }),
  )
export const useJoin = (secret: string) =>
  useFlow(() => createJoin(backend({ invitationToken: secret }), browserPasskeys))
/** For the two admins. It forgets everything when the browser puts the page away, also when somebody then goes back to it. */
export function useAdmin() {
  const [state, flow] = useFlow(() => createAdmin(call, browserPasskeys))
  useEffect(() => {
    const comesBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) void flow.open()
    }
    window.addEventListener('pagehide', flow.close)
    window.addEventListener('pageshow', comesBack)
    return () => {
      window.removeEventListener('pagehide', flow.close)
      window.removeEventListener('pageshow', comesBack)
    }
  }, [flow])
  return [state, flow] as const
}
