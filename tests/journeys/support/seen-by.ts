import type { Output } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Result } from '../../../web/src/api/client'
import type { Phone } from './phone'

/** Something that some may see and others may not. */
export interface Thing {
  kind: keyof typeof WAYS
  id: string
}

/** One way to come across a thing. */
type Way = (phone: Phone, id: never) => Promise<boolean>
interface Ways {
  /** Knowing where it is. */
  address: Way
  /** Coming across it, in anything that lists such things. */
  lists: Way[]
}

const ALL = { limit: 50 }
/** What a refusal may say to somebody who isn't to know of a thing. */
const QUIET = ['not_found', 'sign_in_required', 'child_view_open']

function opened(result: Result<unknown>): boolean {
  if (!result.ok) expect(QUIET, 'what somebody is told who may not see it').toContain(result.error)
  return result.ok
}

type Items = Result<{ items: unknown[] }>
const has = (result: Items, isIt: (item: never) => boolean) =>
  opened(result) && result.ok && result.data.items.some((item) => isIt(item as never))

async function inACircle(phone: Phone, look: (circleId: string) => Promise<boolean>): Promise<boolean> {
  const mine = await phone.tries('seeCircles', {})
  for (const { id } of mine.ok ? mine.data.items : []) if (await look(id)) return true
  return false
}

type Entry = Output<'seeTimeline'>['items'][number]
/** On their own timeline, and on that of a circle. */
const onTimelines = (isIt: (entry: Entry) => boolean): Way[] => [
  async (phone) => has(await phone.tries('seeTimeline', ALL), isIt),
  async (phone) =>
    inACircle(phone, async (circleId) => has(await phone.tries('seeCircleTimeline', { circleId, ...ALL }), isIt)),
]
/** A timeline names one thing of each gathering, and opening it shows the rest. */
async function inAGathering(phone: Phone, timeline: Result<Output<'seeTimeline'>>, turnId: string): Promise<boolean> {
  if (!opened(timeline) || !timeline.ok) return false
  for (const { turn } of timeline.data.items) {
    if (!turn) continue
    const all = await phone.tries('seeGathering', { threadId: turn.threadId })
    if (all.ok && all.data.threads.some(({ turns }) => turns.some(({ id }) => id === turnId))) return true
  }
  return false
}
const byId = (id: string) => (one: { id: string }) => one.id === id
/** The same for a kind of thing, which only has to say where it stands on a timeline. */
const timelined = (idIn: (entry: Entry) => string | undefined): Way[] => {
  const ways = (id: string) => onTimelines((entry) => idIn(entry) === id)
  return [0, 1].map((at) => (phone: Phone, id: string) => ways(id)[at]?.(phone, id as never) ?? Promise.resolve(false))
}

const WAYS = {
  post: {
    address: async (phone: Phone, postId: string) => opened(await phone.tries('seePost', { postId })),
    lists: timelined(({ post }) => post?.id),
  },
  letter: {
    address: async (phone: Phone, letterId: string) => opened(await phone.tries('seeLetter', { letterId })),
    lists: [
      async (phone: Phone, id: string) => has(await phone.tries('seeLetters', ALL), byId(id)),
      ...timelined(({ letter }) => letter?.id),
    ],
  },
  memory: {
    address: async (phone: Phone, memoryId: string) => opened(await phone.tries('seeMemory', { memoryId })),
    lists: [
      async (phone: Phone, id: string) =>
        inACircle(phone, async (circleId) =>
          has(await phone.tries('seeCircleMemories', { circleId, ...ALL }), byId(id)),
        ),
      ...timelined(({ memory }) => memory?.id),
    ],
  },
  /** A question, a story or a reply. */
  turn: {
    address: async (phone: Phone, turnId: string) => opened(await phone.tries('seeShow', { turnId })),
    lists: [
      async (phone: Phone, id: string) => inAGathering(phone, await phone.tries('seeTimeline', ALL), id),
      async (phone: Phone, id: string) =>
        inACircle(phone, async (circleId) =>
          inAGathering(phone, await phone.tries('seeCircleTimeline', { circleId, ...ALL }), id),
        ),
    ],
  },
  thread: {
    address: async (phone: Phone, threadId: string) => opened(await phone.tries('seeThread', { threadId })),
    lists: [
      async (phone: Phone, id: string) =>
        inACircle(phone, async (circleId) => has(await phone.tries('seeThreads', { circleId, ...ALL }), byId(id))),
    ],
  },
  reading: {
    address: async (phone: Phone, readingId: string) => opened(await phone.tries('seeReading', { readingId })),
    lists: [
      async (phone: Phone, id: string) =>
        inACircle(phone, async (circleId) => has(await phone.tries('seeReadings', { circleId, ...ALL }), byId(id))),
    ],
  },
  circle: {
    address: async (phone: Phone, circleId: string) => opened(await phone.tries('seeCircle', { circleId })),
    lists: [async (phone: Phone, id: string) => has(await phone.tries('seeCircles', {}), byId(id))],
  },
  child: {
    address: async (phone: Phone, childId: string) => opened(await phone.tries('seeChild', { childId })),
    lists: [async (phone: Phone, id: string) => has(await phone.tries('seeChildren', {}), byId(id))],
  },
  /** A file has no list of its own. */
  file: {
    address: async (phone: Phone, mediaId: string) => opened(await phone.tries('seeMedia', { mediaId })),
    lists: [],
  },
} satisfies Record<string, Ways>

/** Asks everybody for a thing, by its address and in every list, and says who sees it but shouldn't, or the reverse. */
export async function expectOnly(thing: Thing, who: Phone[], everybody: Phone[]): Promise<void> {
  const { address, lists }: Ways = WAYS[thing.kind]
  // All at once: from far away, one after the other takes ten seconds.
  const asked = everybody.map(async (phone): Promise<[string, string]> => {
    const isOpen = await address(phone, thing.id as never)
    let isListed = lists.length === 0 && isOpen
    for (const look of lists) isListed = (await look(phone, thing.id as never)) || isListed
    return [phone.of, inWords(isOpen, isListed)]
  })
  const seen = Object.fromEntries(await Promise.all(asked))
  const right = Object.fromEntries(
    everybody.map(({ of }) => {
      const mayIt = who.some((phone) => phone.of === of)
      return [of, inWords(mayIt, mayIt)]
    }),
  )
  expect(seen, `who sees this ${thing.kind}`).toEqual(right)
}

const inWords = (isOpen: boolean, isListed: boolean) =>
  `${isOpen ? 'can' : "can't"} open it, and ${isListed ? 'finds' : "doesn't find"} it in a list`
