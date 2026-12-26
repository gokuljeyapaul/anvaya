import { isUnanswered } from './children-here'
import { isSafeFor } from './safe'
import type { Viewer } from './viewer'

/**
 * Whether what is shared with a circle has opened there, as SQL over a row of `post_circle` or `memory_circle` under this
 * name. The one definition. Only the database's own clock says so. Until then nobody but whoever shared it may know of it.
 */
export const isOpenIn = (shared: string, by: Clock = 'now()') => `${shared}.shared_at <= ${by}`

/**
 * Up to when, as SQL. `now()` stands still in a transaction, so what opens while a change waits for its turn is seen by
 * others before the change ends. Whoever asks who may have seen something says `SOON`.
 */
export type Clock = 'now()' | typeof SOON
export const SOON = `statement_timestamp() + interval '5 seconds'`

/** The same for a post, over a row of `post_circle`. One for a child waits for the yes of every parent as well. */
export const isPostOpenIn = (shared: string, by?: Clock) => `(${isOpenIn(shared, by)} and not exists (
  select 1 from post made where made.id = ${shared}.post_id and ${isUnanswered('made.child_id', `${shared}.circle_id`)}))`

/**
 * Who may see a post, as SQL over `post`. The one definition: can() and every list use it.
 * Its author always does. Others do while they are in a circle it has opened in, once it was looked at.
 */
export function maySeePost(viewer: Viewer, by?: Clock): string {
  return `(post.id in (
    select own.id from post own where own.author_id = ${viewer}
    union all
    select shared.post_id from post_circle shared
      join circle_member viewer on viewer.circle_id = shared.circle_id
     where viewer.person_id = ${viewer} and viewer.removed_at is null and ${isPostOpenIn('shared', by)}
  ) and ${isSafeFor({ kind: 'post', id: 'post.id', author: 'post.author_id' }, viewer)})`
}
