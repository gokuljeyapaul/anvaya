import type { CircleId, Entry, Input, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { readPosts } from '../posts'
import { readEntries } from './entries'
import type { Place } from './entries'
import { createPlaces } from './places'

type Page = Output<'seeTimeline'>

/** Everything someone can see, in order and a page at a time. Owns: timeline_key. */
export function createTimelines(db: DatabasePort) {
  const places = createPlaces(db)

  return {
    /** One circle's, or everything the viewer can see. Null when `before` isn't a place in this very timeline. */
    async see(
      viewer: PersonId,
      circleId: CircleId | null,
      { before, limit, order }: Input<'seeTimeline'>,
    ): Promise<Page | null> {
      const timeline = [viewer, circleId ?? 'everything', order]
      let from: Place | null = null
      if (before !== undefined) {
        from = await places.read(timeline, before)
        if (!from) return null
      }
      // One more than asked for tells whether there is another page.
      const found = await readEntries(db, { viewer, circleId, order, from, count: limit + 1 })
      const rows = found.slice(0, limit)
      const posts = new Map(
        (
          await readPosts(
            db,
            viewer,
            rows.map(({ id }) => id),
          )
        ).map((post) => [post.id, post]),
      )

      const items = rows.flatMap(({ place: _place, ...row }): Entry[] => {
        const post = posts.get(row.id as string as Post['id']) ?? null
        // Taken back or deleted while we were looking.
        return row.kind === 'post' && !post ? [] : [{ ...row, post }]
      })
      const last = found.length > limit ? rows.at(-1) : undefined
      return { items, next: last ? await places.write(timeline, last.place) : null }
    },
  }
}

type Post = NonNullable<Entry['post']>
export type Timelines = ReturnType<typeof createTimelines>
