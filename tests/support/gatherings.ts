import type { Circle, Gathering, Input, Output, Turn } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import type { FakeAi } from '../../api/src/integrations/fake'
import { relativeIn, send } from './circles'
import type { Someone } from './circles'
import { allowsAi } from './helper'
import { must } from './people'
import { safeFamily } from './safety'
import type { SafeFamily } from './safety'
import { seeCircleTimeline } from './timelines'
import type { Entry } from './timelines'
import type { WorldOptions } from './world'

type Home = Pick<Circle, 'id'>
type Asked = Output<'ask'>

/** How many sides one person can add to one gathering, and how often somebody can be asked in it in a day. */
export const SIDES_MAX = 5
export const ASKED_DAILY_MAX = 5

export const seeGathering = (call: Call, threadId: string) => send<Gathering>(call, 'seeGathering', { threadId })
export const addSaid = (call: Call, threadId: string, said: Input<'reply'>['said']) =>
  send<Turn>(call, 'addSide', { threadId, said })
export const addSide = (call: Call, threadId: string, text: string) => addSaid(call, threadId, { kind: 'text', text })
export const leaveGathering = (call: Call, threadId: string) => send<object>(call, 'leaveGathering', { threadId })
export const handOver = (call: Call, threadId: string, { id }: Pick<Someone, 'id'>, withoutJoining = false) =>
  send<Asked>(call, 'handOver', { threadId, tellerId: id, withoutJoining })
export const seeSideHint = (call: Call, threadId: string, text: string) =>
  send<{ soundsLikeItsOwn: boolean }>(call, 'seeSideHint', { threadId, text })

/** A question to somebody with an account. `more` says which gathering it belongs to, or what it started from. */
export const asks = (call: Call, circle: Home, { id }: Pick<Someone, 'id'>, text: string, more: object = {}) =>
  send<Asked>(call, 'ask', {
    circleId: circle.id,
    tellerId: id,
    question: { kind: 'text', text },
    withoutJoining: false,
    ...more,
  })
export const says = async (call: Call, threadId: string, text: string): Promise<Turn> =>
  must(await call('reply', { threadId: threadId, said: { kind: 'text', text } }))

export const ASKED = 'Where did you two meet?'
export const TOLD = 'At the bus stop, in the rain.'

export interface GatheredFamily extends SafeFamily {
  paati: Someone
  /** Arjun asked Appa, who told his story, and the whole circle can hear it. */
  threadId: Turn['threadId']
  storyId: Turn['id']
}
/** With `withAi`, Arjun, Appa and Meera said yes to AI before anything was asked or told. A later yes doesn't reach back. */
export async function gatheredFamily(settings?: WorldOptions, { withAi = false } = {}): Promise<GatheredFamily> {
  const family = await safeFamily(settings)
  const { world, arjun, meera, appa, circle } = family
  if (withAi) for (const { call } of [arjun, appa, meera]) await allowsAi(call)
  const paati = await relativeIn(world, circle, 'Kamala')
  const threadId = must(await asks(arjun.call, circle, appa, ASKED)).thread.id
  const { id: storyId } = await says(appa.call, threadId, TOLD)
  must(await arjun.call('confirmSpeaker', { turnId: storyId }))
  await world.settle()
  return { ...family, paati, threadId, storyId }
}

/** Every word in a gathering that somebody may read, in order. */
export const wordsIn = async (call: Call, threadId: string) =>
  must(await seeGathering(call, threadId)).threads.flatMap(({ turns }) => turns.map(({ text }) => text))

/** Whose stories a circle's questions still wait for, as this person sees it in the list and in the gathering. */
export async function waitedFor(call: Call, circle: Home, threadId: string): Promise<(string | null)[]> {
  const { waitingFor } = must(await seeGathering(call, threadId))
  const listed = must(await call('seeThreads', { circleId: circle.id, waiting: true })).items
  const isListed = new Set<string>(listed.map(({ id }) => id))
  return waitingFor.filter((one) => isListed.has(one.threadId)).map(({ teller }) => teller.name)
}

/** The entries about questions and stories on a circle's timeline. */
export const cardsOf = async (call: Call, circle: Home): Promise<Entry[]> =>
  must(await seeCircleTimeline(call, circle)).items.filter(({ turn }) => turn !== null)

export const JUDGE_SIDE_PAISE = 3
/** What is given to whoever judges whether a side belongs there. */
export interface SideJudged {
  /** The question and the story, but only of those who said yes to AI themselves. */
  about: string[]
  side: string
}
/** Whoever judges that. `judge.side` answers whether it sounds like a story of its own. In `calls` it is "judge_side". */
export function giveSideJudge(ai: FakeAi, says = true): SideJudged[] {
  const judged: SideJudged[] = []
  const side = (asked: SideJudged) => {
    judged.push(asked)
    ai.calls.push('judge_side')
    return ai.broken.has('judge_side') ? Promise.reject(new Error('judge_side is down')) : Promise.resolve(says)
  }
  Object.assign(ai.judge, { side })
  Object.assign(ai.prices, { judgeSide: JUDGE_SIDE_PAISE })
  return judged
}

export const refusalOf = (result: Result<unknown>) => (result.ok ? null : result.error)
