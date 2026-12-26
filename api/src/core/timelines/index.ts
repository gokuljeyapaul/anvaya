import type { ChildId, CircleId, Entry, EntryId, Input, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { readLetters } from '../letters'
import { readMemories } from '../memories'
import { readPosts } from '../posts'
import { readGatherings } from '../stories'
import { readEntries } from './entries'
import type { Days, EntryRow, Place, Shown } from './entries'
import { markSeen } from './new'
import { createPlaces } from './places'

/** Which entries, in which order, and up to when a letter must have landed. */
interface Asked {
  viewer: PersonId
  /** Null for everything the viewer can see. */
  circleId: CircleId | null
  childId?: ChildId
  order: Input<'seeTimeline'>['order']
  show: Shown
  days: Days
  now: Date
}

/** Everything someone can see, in order and a page at a time. Owns: timeline_key, seen. */
export function createTimelines(db: DatabasePort, now: () => Date) {
  const places = createPlaces(db)

  /** Null when `before` isn't a place in this very timeline. */
  async function readPage(asked: Asked, { before, limit }: Input<'seeLetters'>) {
    const { viewer, circleId, childId, order, show, days } = asked
    const timeline = [viewer, show, childId ?? circleId ?? 'everywhere', order, days.join('/')]
    let after: Place | null = null
    if (before !== undefined) {
      after = await places.read(timeline, before)
      if (!after) return null
    }
    // One more than asked for tells whether there is another page.
    const found = await readEntries(db, { ...asked, after, count: limit + 1 })
    const rows = found.slice(0, limit)
    const last = found.length > limit ? rows.at(-1) : undefined
    const upTo = after ? after[3] : rows[0]?.place[1]
    return { rows, upTo, next: last ? await places.write(timeline, [...last.place, upTo]) : null }
  }

  async function open(rows: EntryRow[], viewer: PersonId, at: Date, upTo?: string): Promise<Entry[]> {
    const idsOf = (kind: EntryRow['kind']) => rows.filter((row) => row.kind === kind).map(({ id }) => id)
    const [posts, letters, memories, gatherings] = await Promise.all([
      readPosts(db, viewer, idsOf('post')).then(byId),
      readLetters(db, viewer, idsOf('letter'), at).then(byId),
      readMemories(db, viewer, idsOf('memory')).then(byId),
      readGatherings(db, viewer, idsOf('gathering'), upTo ?? null),
    ])
    return rows.flatMap(({ place: _place, kind, ...row }): Entry[] => {
      const gathering = gatherings.get(row.id)
      const post = posts.get(row.id) ?? null
      const letter = letters.get(row.id) ?? null
      const memory = memories.get(row.id) ?? null
      if (gathering) return [{ ...row, ...gathering, post, letter, memory }]
      // Taken back or deleted while we were looking.
      const isGone = kind === 'gathering' || !(post ?? letter ?? memory)
      return isGone ? [] : [{ ...row, kind, post, letter, memory, turn: null }]
    })
  }

  /** By when each arrived, unless another order is asked for. */
  async function listed(
    show: Shown,
    viewer: PersonId,
    circleId: CircleId | null,
    paging: Input<'seeLetters'>,
    of: Partial<Pick<Asked, 'childId' | 'order' | 'days'>> = {},
  ) {
    const asked = { viewer, circleId, order: 'arrived', show, days: [null, null], now: now(), ...of } as const
    const page = await readPage(asked, paging)
    return page && { items: await open(page.rows, viewer, asked.now, page.upTo), next: page.next }
  }

  async function memoriesIn(...asked: Parameters<typeof listed>): Promise<Output<'seeMemories'> | null> {
    const page = await listed(...asked)
    return page && { items: page.items.flatMap(({ memory }) => memory ?? []), next: page.next }
  }

  return {
    markSeen: (viewer: PersonId, { what }: Input<'markSeen'>) => markSeen(db, viewer, what, now()),

    /** One circle's. Null, here and below, when `before` isn't a place in this very timeline. */
    ofCircle: (viewer: PersonId, { circleId, order, from, to, ...paging }: Input<'seeCircleTimeline'>) =>
      listed('everything', viewer, circleId, paging, { order, days: [from ?? null, to ?? null] }),

    /** Everything the viewer can see. */
    own: (viewer: PersonId, { order, from, to, ...paging }: Input<'seeTimeline'>) =>
      listed('everything', viewer, null, paging, { order, days: [from ?? null, to ?? null] }),

    async letters(viewer: PersonId, paging: Input<'seeLetters'>): Promise<Output<'seeLetters'> | null> {
      const page = await listed('letters', viewer, null, paging)
      return page && { items: page.items.flatMap(({ letter }) => letter ?? []), next: page.next }
    },

    /** Those someone wrote. */
    async ownPosts(
      viewer: PersonId,
      { private: hidden, ...paging }: Input<'seePosts'>,
    ): Promise<Output<'seePosts'> | null> {
      const page = await listed(hidden ? 'private_posts' : 'own_posts', viewer, null, paging)
      return page && { items: page.items.flatMap(({ post }) => post ?? []), next: page.next }
    },

    /** Those someone wrote for a child of theirs. */
    async postsForChild(
      viewer: PersonId,
      { childId, ...paging }: Input<'seeChildPosts'>,
    ): Promise<Output<'seeChildPosts'> | null> {
      const page = await listed('child_posts', viewer, null, paging, { childId })
      return page && { items: page.items.flatMap(({ post }) => post ?? []), next: page.next }
    },

    /** Those someone made. */
    ownMemories: (viewer: PersonId, { private: hidden, ...paging }: Input<'seeMemories'>) =>
      memoriesIn(hidden ? 'private_memories' : 'own_memories', viewer, null, paging),
    /** Those shared with a circle, by when they were. */
    memoriesOfCircle: (viewer: PersonId, { circleId, ...paging }: Input<'seeCircleMemories'>) =>
      memoriesIn('memories', viewer, circleId, paging),
  }
}

export { lastArrivedIn } from './entries'
export { circlesWithNewThings, forgetSeenBy, forgetSeenIn } from './new'

/** What an entry is about has the same id as the entry. */
const byId = <One extends { id: string }>(all: One[]) => new Map(all.map((one) => [one.id as EntryId, one]))

export type Timelines = ReturnType<typeof createTimelines>
