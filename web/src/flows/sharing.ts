import type {
  Check,
  CircleId,
  Happened,
  Letter,
  LetterDraftId,
  LetterId,
  MediaId,
  Post,
  PostId,
  SendId,
} from '@anvaya/shared'
import type { Call, Result } from '../api/client'

/** Now is a post. On a day, or by slow post, it is a letter to everybody in the circle. */
export type When = { is: 'now' } | { is: 'day'; day: string } | { is: 'slow_post' }

export interface Written {
  text: string | null
  mediaIds: MediaId[]
  happened: Happened | null
  draftId: LetterDraftId | null
  /** The same whenever this one thing is sent again. */
  sendId: SendId
}

/** Something that was shared, and how it is getting on. */
export type Shared = {
  circleIds: CircleId[]
  /** Null once others can see it. */
  check: Check | null
} & (
  | { kind: 'post'; id: PostId }
  /** `landsOn` is the first day somebody gets it, where they live. */
  | { kind: 'letter'; id: LetterId; landsOn: string | null }
)

const YEAR_MS = 365 * 24 * 60 * 60 * 1000
const SOONEST_MS = 60_000

/** In the morning of that day on this phone. Null for a day that is over, or more than a year away. */
export function morningOf(day: string): string | null {
  const morning = new Date(`${day}T09:00`)
  const wait = morning.getTime() - Date.now()
  return wait > SOONEST_MS && wait < YEAR_MS ? morning.toISOString() : null
}

const ofPost = ({ id, check }: Post, circleIds: CircleId[]): Shared => ({
  kind: 'post',
  id,
  check: check ?? null,
  circleIds,
})

function ofLetter({ id, check, deliveries }: Letter, circleIds: CircleId[]): Shared {
  const [first] = (deliveries ?? []).map(({ landsOn }) => landsOn).toSorted()
  return { kind: 'letter', id, check: check ?? null, circleIds, landsOn: first ?? null }
}

const made = <T>(result: Result<T>, make: (data: T) => Shared): Result<Shared> =>
  result.ok ? { ok: true, data: make(result.data) } : result

/** The only place from which a post or letter goes to circles. */
export function createSharing(call: Call) {
  return {
    async post({ draftId, ...written }: Written, circleIds: CircleId[]): Promise<Result<Shared>> {
      const posted = await call('createPost', { ...written, circleIds, ...(draftId && { draftId }) })
      return made(posted, (post) => ofPost(post, circleIds))
    },
    async letter(written: Written, circleId: CircleId, sendAs: 'post' | { at: string }): Promise<Result<Shared>> {
      const { text, mediaIds, draftId, sendId } = written
      const letter = { circleId, to: 'everyone', text, mediaIds, sendAs, sendId, ...(draftId && { draftId }) } as const
      return made(await call('sendLetter', letter), (sent) => ofLetter(sent, [circleId]))
    },
    /** Who would see an older post there, and when. It has to be shown before they say yes. */
    look: (postId: PostId, circleId: CircleId) => call('seePostSharing', { postId, circleId }),
    /** In one more circle, with the `mark` of what they were just shown. Or null, for one less. */
    show: (postId: PostId, circleId: CircleId, mark: string | null) =>
      mark === null ? call('unsharePost', { postId, circleId }) : call('sharePost', { postId, circleId, mark }),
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

export const newSendId = () => crypto.randomUUID() as SendId

export const isBeingChecked = ({ check }: Pick<Shared, 'check'>): boolean =>
  check?.status === 'checking' || check?.status === 'waiting'
