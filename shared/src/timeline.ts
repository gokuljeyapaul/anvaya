import { z } from 'zod'
import { CircleId, EntryId, PersonId, PostId, ThreadId, TurnId } from './ids'
import { Media, Name, Timestamp } from './models'

/** When something happened, as exactly as anyone knows: 1974, June 1974, or 2 June 1974. */
export const Happened = z
  .object({ year: z.int().min(1).max(9999), month: z.int().min(1).max(12).optional(), day: z.int().min(1).optional() })
  .refine(({ year, month, day }) => day === undefined || (month !== undefined && day <= daysIn(year, month)))
export type Happened = z.infer<typeof Happened>

/** The calendar repeats every 400 years, and JavaScript misreads the years before 100. */
const daysIn = (year: number, month: number) => new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate()

const Author = z.object({ personId: PersonId, name: Name })
/** Without a name when they have closed their account, and only their question is left beside someone's answer. */
const From = Author.extend({ name: Name.nullable() })

export const Post = z.object({
  id: PostId,
  author: Author,
  text: z.string().nullable(),
  /** In the order they were chosen. */
  media: z.array(Media),
  happened: Happened.nullable(),
  /** Where it is shared. Null for everyone but its author. */
  circles: z.array(CircleId).nullable(),
  /** Null for everyone but its author: something old may have been shared only now. */
  createdAt: Timestamp.nullable(),
})
export type Post = z.infer<typeof Post>

/** One thing on a timeline, as one person sees it. */
export const Entry = z.object({
  id: EntryId,
  kind: z.enum(['post', 'question', 'story', 'reply']),
  /** When it reached the person looking. */
  arrivedAt: Timestamp,
  happened: Happened.nullable(),
  from: From,
  /** Only circles the person looking is in. */
  circles: z.array(z.object({ id: CircleId, name: Name })),
  /** Shared with nobody. */
  private: z.boolean(),
  post: Post.nullable(),
  turn: z.object({ threadId: ThreadId, turnId: TurnId }).nullable(),
})
export type Entry = z.infer<typeof Entry>
