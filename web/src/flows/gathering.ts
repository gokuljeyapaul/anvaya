import type { Gathering, GatheringId, Member, PersonId, Profile, Thread, ThreadCard, ThreadId } from '@anvaya/shared'
import type { Turn, TurnId, WaitingFor } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { createHeard } from './heard'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { wordsOf } from './listen'
import type { Words } from './listen'
import { createPage, troubleWith } from './page'
import type { PageState, PageTrouble } from './page'
import { createPlayer, voiceOf } from './player'
import type { PlayerState, Sound } from './player'
import { together } from './together'

/** One question or story in a gathering, with what the person looking may do with it. */
export interface Part {
  thread: Thread
  /** Null for a side, which nobody asked for. */
  question: Turn | null
  story: Turn | null
  replies: Turn[]
  words: Words
  /** Nobody has told this one yet, and somebody still may. */
  isWaiting: boolean
  /** They were asked and haven't told it. Still welcome when somebody else was asked instead: `useTell(thread.id)`. */
  mayTell: boolean
  /** Only whoever asked can say "Yes, that's them". Before it nobody else hears the story. */
  mayConfirm: boolean
  /** Whoever asked can ask somebody else instead: `useAsk({ insteadOf: thread.id })`. */
  mayHandOver: boolean
  /** A side can become a story of its own, for whoever told it and whoever asked. */
  mayLeave: boolean
}

type Doing = { is: 'nothing' | 'working' } | { is: 'refused'; why: PageTrouble }

export interface GatheringPage {
  me: Profile
  members: Member[]
  /** For asking further in it: `useAsk({ gatheringId, circleId })`. */
  gatheringId: GatheringId
  circleId: Thread['circleId']
  /** The question with its story, then the sides and further questions, in the order they were begun. */
  parts: Part[]
  waitingFor: WaitingFor[]
  /** Their own story that somebody waits for. Say it above everything else. */
  waitsForMe: WaitingFor | null
  mayAddSide: boolean
  mayAskFurther: boolean
  startedFrom: ThreadCard | null
  ledTo: ThreadCard[]
  /** `what` is the id of a turn. */
  sound: PlayerState
  doing: Doing
}

export interface GatheringFlow extends Flow<PageState<GatheringPage>> {
  open: () => Promise<void>
  close: () => void
  play: (turnId: TurnId) => Promise<void>
  quiet: () => void
  confirm: (turnId: TurnId) => Promise<void>
  /** Makes a side a story of its own. What was added to it goes along. */
  leave: (threadId: ThreadId) => Promise<void>
}

interface GatheringNeeds {
  call: Call
  /** Any of its threads. */
  threadId: ThreadId
  sound: () => Sound
}

const WORDS_EVERY_MS = 3000
const LOOK_EVERY_MS = 10_000

const isOpen = ({ check }: Turn) => !check || check.status === 'fine'

function partsOf({ threads, waitingFor }: Gathering, me: PersonId): Part[] {
  const began = threads.some(({ sideOf, askedBy }) => !sideOf && askedBy.personId === me)
  return threads.map((thread) => {
    const { turns, id } = thread
    const story = turns.find(({ kind }) => kind === 'story') ?? null
    const isWaiting = waitingFor.some(({ threadId }) => threadId === id)
    return {
      ...{ thread, story, isWaiting, question: turns.find(({ kind }) => kind === 'question') ?? null },
      replies: turns.filter(({ kind }) => kind === 'reply'),
      words: story ? wordsOf(story) : { is: 'not_allowed' },
      ...rightsIn(thread, story, isWaiting, { me, began }),
    }
  })
}

type Rights = Pick<Part, 'mayTell' | 'mayConfirm' | 'mayHandOver' | 'mayLeave'>
/** Only for comfort: the backend decides. `began`: whether they asked the first question of all this. */
function rightsIn(
  { askedBy, teller, sideOf }: Thread,
  story: Turn | null,
  isWaiting: boolean,
  { me, began }: { me: PersonId; began: boolean },
): Rights {
  const [isAsker, isTeller, isSide] = [askedBy.personId === me, teller.personId === me, sideOf !== undefined]
  return {
    mayTell: !story && !isSide && isTeller,
    mayConfirm: story !== null && !story.speakerConfirmed && isAsker,
    mayHandOver: isWaiting && isAsker,
    mayLeave: isSide && (began || isTeller),
  }
}

function pageOf(gathering: Gathering, me: Profile, members: Member[]): Omit<GatheringPage, 'sound' | 'doing'> {
  const { id: gatheringId, circleId, waitingFor, startedFrom, ledTo } = gathering
  const parts = partsOf(gathering, me.id)
  return {
    ...{ me, members, gatheringId, circleId, parts, waitingFor, startedFrom, ledTo },
    waitsForMe: waitingFor.find(({ teller }) => teller.personId === me.id) ?? null,
    // Only for comfort, as in each part.
    mayAddSide: parts.some(({ story }) => story?.speakerConfirmed === true && isOpen(story)),
    mayAskFurther: parts.some(({ thread }) => !thread.sideOf && thread.askedBy.personId === me.id),
  }
}

export function createGathering({ call, threadId, sound }: GatheringNeeds): GatheringFlow {
  const heard = createHeard(call)
  const player = createPlayer(sound)
  const doing = hold<Doing>({ is: 'nothing' })
  let isClosed = false

  const page = createPage(
    async () => {
      const all = await together(call('seeProfile', {}), call('seeGathering', { threadId }))
      if (!all.ok) return all
      const [me, gathering] = all.data
      // Nothing waits for names: without them, everybody has their own.
      const circle = await call('seeCircle', { circleId: gathering.circleId })
      void heard.look(me.id, gathering.threads)
      return { ok: true, data: pageOf(gathering, me, circle.ok ? circle.data.members : []) }
    },
    ({ parts }) => (parts.some(({ words }) => words.is === 'waiting') ? WORDS_EVERY_MS : LOOK_EVERY_MS),
  )

  function now(): PageState<GatheringPage> {
    const state = page.now()
    if (state.show !== 'ready') return state
    return { show: 'ready', data: { ...state.data, sound: player.now(), doing: doing.now() } }
  }
  const state = madeOf([page, player, doing], now)

  async function does(what: () => Promise<Result<unknown>>): Promise<void> {
    if (doing.now().is === 'working') return
    doing.set({ is: 'working' })
    const done = await what()
    if (done.ok && !isClosed) await page.open()
    doing.set(done.ok ? { is: 'nothing' } : { is: 'refused', why: troubleWith(done.error) })
  }

  return {
    now: state.now,
    watch: state.watch,
    open() {
      isClosed = false
      return page.open()
    },
    close() {
      isClosed = true
      page.close()
      player.stop()
    },
    async play(turnId) {
      const how = await player.play(turnId, voiceOf(call, turnId))
      const seen = page.now()
      if (how !== 'ended' || seen.show !== 'ready') return
      const part = seen.data.parts.find(({ thread }) => thread.turns.some(({ id }) => id === turnId))
      if (part) await heard.played(seen.data.me.id, part.thread, turnId)
    },
    quiet: player.stop,
    confirm: (turnId) => does(() => call('confirmSpeaker', { turnId })),
    leave: (side) => does(() => call('leaveGathering', { threadId: side })),
  }
}
