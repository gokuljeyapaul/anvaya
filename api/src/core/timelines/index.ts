import type { CircleId, Entry, EntryId, Input, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { readEnvelopes, readLetters } from '../letters'
import { readMemories } from '../memories'
import { readPosts } from '../posts'
import { readEntries } from './entries'
import type { EntryRow, Place, Shown } from './entries'
import { createPlaces } from './places'

/** Which entries, in which order, and up to when a letter must have landed. */
interface Asked {
  viewer: PersonId
  /** Null for everything the viewer can see. */
  circleId: CircleId | null
  order: Input<'seeTimeline'>['order']
  show: Shown
  now: Date
}

/** Everything someone can see, in order and a page at a time. Owns: timeline_key. */
export function createTimelines(db: DatabasePort, now: () => Date) {
  const places = createPlaces(db)

  /** Null when `before` isn't a place in this very timeline. */
  async function readPage(asked: Asked, { before, limit }: Input<'seeLetters'>) {
    const { viewer, circleId, order, show } = asked
    const timeline = [viewer, show, circleId ?? 'everywhere', order]
    let from: Place | null = null
    if (before !== undefined) {
      from = await places.read(timeline, before)
      if (!from) return null
    }
    // One more than asked for tells whether there is another page.
    const found = await readEntries(db, { ...asked, from, count: limit + 1 })
    const rows = found.slice(0, limit)
    const last = found.length > limit ? rows.at(-1) : undefined
    return { rows, next: last ? await places.write(timeline, last.place) : null }
  }

  async function open(rows: EntryRow[], viewer: PersonId, at: Date): Promise<Entry[]> {
    const idsOf = (kind: Entry['kind']) => rows.filter((row) => row.kind === kind).map(({ id }) => id)
    const [posts, letters, memories] = await Promise.all([
      readPosts(db, viewer, idsOf('post')).then(byId),
      readLetters(db, viewer, idsOf('letter'), at).then(byId),
      readMemories(db, viewer, idsOf('memory')).then(byId),
    ])
    return rows.flatMap(({ place: _place, ...row }) => {
      const post = posts.get(row.id) ?? null
      const letter = letters.get(row.id) ?? null
      const memory = memories.get(row.id) ?? null
      // Taken back or deleted while we were looking. A turn is only named here, and opened by itself.
      const isGone = row.turn === null && !(post ?? letter ?? memory)
      return isGone ? [] : [{ ...row, post, letter, memory }]
    })
  }

  async function memoriesIn(viewer: PersonId, circleId: CircleId | null, paging: Input<'seeMemories'>) {
    const show = circleId === null ? 'own_memories' : 'memories'
    const asked = { viewer, circleId, order: 'arrived', show, now: now() } as const
    const page = await readPage(asked, paging)
    if (!page) return null
    const items = await open(page.rows, viewer, asked.now)
    return { items: items.flatMap(({ memory }) => memory ?? []), next: page.next }
  }

  /** Told once, at the top. */
  const comingTo = (viewer: PersonId, at: Date, before: string | undefined) =>
    before === undefined ? readEnvelopes(db, viewer, at) : Promise.resolve([])

  return {
    /** One circle's. Null, here and below, when `before` isn't a place in this very timeline. */
    async ofCircle(
      viewer: PersonId,
      { circleId, order, ...paging }: Input<'seeCircleTimeline'>,
    ): Promise<Output<'seeCircleTimeline'> | null> {
      const asked = { viewer, circleId, order, show: 'everything' as const, now: now() }
      const page = await readPage(asked, paging)
      return page && { items: await open(page.rows, viewer, asked.now), next: page.next }
    },

    /** Everything the viewer can see, and which letters are on their way to them. */
    async own(viewer: PersonId, { order, ...paging }: Input<'seeTimeline'>): Promise<Output<'seeTimeline'> | null> {
      const asked = { viewer, circleId: null, order, show: 'everything' as const, now: now() }
      const page = await readPage(asked, paging)
      if (!page) return null
      const onTheWay = await comingTo(viewer, asked.now, paging.before)
      const items = await open(page.rows, viewer, asked.now)
      return { items, next: page.next, ...(onTheWay.length > 0 ? { onTheWay } : {}) }
    },

    async letters(viewer: PersonId, paging: Input<'seeLetters'>): Promise<Output<'seeLetters'> | null> {
      const asked = { viewer, circleId: null, order: 'arrived', show: 'letters', now: now() } as const
      const page = await readPage(asked, paging)
      if (!page) return null
      const onTheWay = await comingTo(viewer, asked.now, paging.before)
      const items = await open(page.rows, viewer, asked.now)
      return { onTheWay, items: items.flatMap(({ letter }) => letter ?? []), next: page.next }
    },

    /** Those someone made. */
    ownMemories: (viewer: PersonId, paging: Input<'seeMemories'>) => memoriesIn(viewer, null, paging),
    /** Those shared with a circle, by when they were. */
    memoriesOfCircle: (viewer: PersonId, { circleId, ...paging }: Input<'seeCircleMemories'>) =>
      memoriesIn(viewer, circleId, paging),
  }
}

/** What an entry is about has the same id as the entry. */
const byId = <One extends { id: string }>(all: One[]) => new Map(all.map((one) => [one.id as EntryId, one]))

export type Timelines = ReturnType<typeof createTimelines>
