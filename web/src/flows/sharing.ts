import type { Check, ChildId, CircleId, Happened, Letter, LetterDraftId, LetterId, MediaId } from '@anvaya/shared'
import type { MemoryId, Post, PostId, SendId, Wait } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { asForChild } from './for-child'
import { newId } from './new-id'
import type { Stopping } from './waiting'

/** Now is a post. On a day, or by slow post, it is a letter to everybody in the circle. */
export type When = { is: 'now' } | { is: 'day'; day: string } | { is: 'slow_post' }

export interface Written {
  text: string | null
  mediaIds: MediaId[]
  happened: Happened | null
  draftId: LetterDraftId | null
  /** The same whenever this one thing is sent again. */
  sendId: SendId
  forChild: ChildId | null
}

/** Something that was shared, and how it is getting on. */
export type Shared = {
  circleIds: CircleId[]
  /** Null once others can see it. */
  check: Check | null
  /** Where nobody else can see it yet, and when it opens. Empty when it is open. */
  waits: Wait[]
  stopping: Stopping
} & (
  | { kind: 'post'; id: PostId }
  /** `landsOn` is the first day somebody gets it, where they live. */
  | { kind: 'letter'; id: LetterId; landsOn: string | null }
)

/** What can be shown to one more circle later. */
export type Showable = { kind: 'post'; id: PostId } | { kind: 'memory'; id: MemoryId }

const YEAR_MS = 365 * 24 * 60 * 60 * 1000
const SOONEST_MS = 60_000

/** In the morning of that day on this phone. Null for a day that is over, or more than a year away. */
export function morningOf(day: string): string | null {
  const morning = new Date(`${day}T09:00`)
  const wait = morning.getTime() - Date.now()
  return wait > SOONEST_MS && wait < YEAR_MS ? morning.toISOString() : null
}

const ofPost = ({ id, check, waits = [] }: Post, circleIds: CircleId[]): Shared => ({
  kind: 'post',
  id,
  check: check ?? null,
  circleIds,
  waits,
  stopping: { is: 'no' },
})

function ofLetter({ id, check, deliveries, opensAt }: Letter, circleIds: CircleId[]): Shared {
  const [first] = (deliveries ?? []).map(({ landsOn }) => landsOn).toSorted()
  const waits = opensAt === undefined ? [] : circleIds.map((circleId) => ({ circleId, opensAt }))
  return {
    ...{ kind: 'letter', id, check: check ?? null, circleIds, landsOn: first ?? null },
    ...{ waits, stopping: { is: 'no' } },
  }
}

const made = <T>(result: Result<T>, make: (data: T) => Shared): Result<Shared> =>
  result.ok ? { ok: true, data: make(result.data) } : result

/** The only place from which a post or letter goes to circles. */
export function createSharing(call: Call) {
  return {
    async post({ draftId, forChild, ...written }: Written, circleIds: CircleId[]): Promise<Result<Shared>> {
      const more = { ...(draftId && { draftId }), ...asForChild(forChild) }
      const posted = await call('createPost', { ...written, circleIds, ...more })
      return made(posted, (post) => ofPost(post, circleIds))
    },
    async letter(written: Written, circleId: CircleId, sendAs: 'post' | { at: string }): Promise<Result<Shared>> {
      const { text, mediaIds, draftId, forChild, sendId } = written
      const more = { ...(draftId && { draftId }), ...asForChild(forChild) }
      const letter = { circleId, to: 'everyone', text, mediaIds, sendAs, sendId, ...more } as const
      return made(await call('sendLetter', letter), (sent) => ofLetter(sent, [circleId]))
    },
    /** Who would see it there, and when. It has to be shown before they say yes. */
    look: ({ kind, id }: Showable, circleId: CircleId) =>
      kind === 'post'
        ? call('seePostSharing', { postId: id, circleId })
        : call('seeMemorySharing', { memoryId: id, circleId }),
    /** In one more circle, with the `mark` of what they were just shown. Or null, for one less. */
    show({ kind, id }: Showable, circleId: CircleId, mark: string | null): Promise<Result<unknown>> {
      if (kind === 'post') {
        const where = { postId: id, circleId }
        return mark === null ? call('unsharePost', where) : call('sharePost', { ...where, mark })
      }
      const where = { memoryId: id, circleId }
      return mark === null ? call('unshareMemory', where) : call('shareMemory', { ...where, mark })
    },
    /** Something that waits, before anybody else sees it. */
    async stop(shared: Shared): Promise<Result<unknown>> {
      if (shared.kind === 'letter') return call('takeBackLetter', { letterId: shared.id })
      for (const { circleId } of shared.waits) {
        const done = await call('unsharePost', { postId: shared.id, circleId })
        if (!done.ok) return done
      }
      return { ok: true, data: null }
    },
    async lookAgain(shared: Shared): Promise<Shared> {
      const { circleIds } = shared
      const now =
        shared.kind === 'post'
          ? made(await call('seePost', { postId: shared.id }), (post) => ofPost(post, circleIds))
          : made(await call('seeLetter', { letterId: shared.id }), (letter) => ofLetter(letter, circleIds))
      return now.ok ? now.data : shared
    },
  }
}

export const newSendId = () => newId() as SendId

export const isBeingChecked = ({ check }: Pick<Shared, 'check'>): boolean =>
  check?.status === 'checking' || check?.status === 'waiting'
