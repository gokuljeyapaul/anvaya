import { z } from 'zod'
import { GatheringCard } from './gathering'
import { CircleId, EntryId, MemoryId, PostId, ThreadId, TurnId } from './ids'
import { Letter, TextFrom } from './letter'
import { ForChild, Media, Name, Named, Timestamp } from './models'
import { Check } from './safety'

/** When something happened, as exactly as anyone knows: 1974, June 1974, or 2 June 1974. */
export const Happened = z
  .object({
    year: z.int().min(1).max(9999),
    month: z.int().min(1).max(12).optional(),
    day: z.int().min(1).max(31).optional(),
  })
  .refine(({ year, month, day }) => day === undefined || (month !== undefined && day <= daysIn(year, month)))
export type Happened = z.infer<typeof Happened>

/** The calendar repeats every 400 years, and JavaScript misreads the years before 100. */
const daysIn = (year: number, month: number) => new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate()

/** Something that was shared, and that nobody else can see before then. */
export const Wait = z.object({ circleId: CircleId, opensAt: Timestamp })
export type Wait = z.infer<typeof Wait>

/** What sharing something with one circle means. Everything a screen has to say before it is done. */
export const Sharing = z.object({
  /** Everybody else who is in this circle now. Whoever joins later sees it too. */
  people: z.array(Named),
  /** It is for a child, or something in it is. */
  hasChild: z.boolean(),
  isShared: z.boolean(),
  /** When it opens, or would if it was shared now. Null when that is at once, or was before. */
  opensAt: Timestamp.nullable(),
  /** To send back with the yes. It stands for these people, for this child, and for whether it waits. */
  mark: z.string(),
})
export type Sharing = z.infer<typeof Sharing>

export const Post = z.object({
  id: PostId,
  author: Named,
  /** The child its writer made it for. Left out when there is none, or once the profile has gone. */
  forChild: ForChild.optional(),
  text: z.string().nullable(),
  textFrom: TextFrom.optional(),
  /** In the order they were chosen. */
  media: z.array(Media),
  happened: Happened.nullable(),
  /** Whether its words or its date were corrected since. Nobody is told when. */
  changed: z.boolean(),
  /** Where it is shared. Null for everyone but its author. */
  circles: z.array(CircleId).nullable(),
  /** Where nobody else can see it yet, and until when it can still be stopped. Left out for everyone but its author. */
  waits: z.array(Wait).optional(),
  /** Null for everyone but its author: something old may have been shared only now. */
  createdAt: Timestamp.nullable(),
  check: Check.optional(),
})
export type Post = z.infer<typeof Post>

/** What lists and timelines show of a memory. Opening one says what is in it. */
export const MemoryCard = z.object({
  id: MemoryId,
  owner: Named,
  title: z.string(),
  text: z.string().nullable(),
  happened: Happened.nullable(),
  /** Where it is shared. Null for everyone but its owner. */
  circles: z.array(CircleId).nullable(),
  /** Where nobody else can see it yet, and until when it can still be stopped. Left out for everyone but its owner. */
  waits: z.array(Wait).optional(),
  /** Null for everyone but its owner. */
  createdAt: Timestamp.nullable(),
  check: Check.optional(),
})
export type MemoryCard = z.infer<typeof MemoryCard>

/** What somebody can open by itself. Of what was said in a conversation, `markHeard` says how far they are. */
export const SeenThing = z.object({ kind: z.enum(['post', 'letter', 'memory']), id: z.uuid() })
export type SeenThing = z.infer<typeof SeenThing>

/** One thing on a timeline, as one person sees it. */
export const Entry = z.object({
  id: EntryId,
  kind: z.enum(['post', 'question', 'story', 'reply', 'letter', 'memory']),
  /** When it reached the person looking. */
  arrivedAt: Timestamp,
  happened: Happened.nullable(),
  from: Named,
  /** Only circles the person looking is in. */
  circles: z.array(z.object({ id: CircleId, name: Name })),
  /** Shared with nobody. */
  private: z.boolean(),
  /** Somebody else's, and not opened yet by the person looking. In a gathering, something they haven't heard. */
  isNew: z.boolean(),
  post: Post.nullable(),
  letter: Letter.nullable(),
  memory: MemoryCard.nullable(),
  /**
   * Of a gathering, the first thing in it that the person looking may hear. `kind` and `from` are of that too.
   * `forChild` is for a question that somebody asked for a child of theirs.
   */
  turn: z.object({ threadId: ThreadId, turnId: TurnId, forChild: ForChild.optional() }).nullable(),
  /** A question with everything that belongs to it is one entry. Left out for anything else. */
  gathering: GatheringCard.optional(),
})
export type Entry = z.infer<typeof Entry>
