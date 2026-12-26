import { isSafeFor } from './safe'
import type { Viewer } from './viewer'

/**
 * Whether what is shared with a circle has opened there, as SQL over a row of `post_circle` or `memory_circle` under this
 * name. The one definition. Only the database's own clock says so. Until then nobody but whoever shared it may know of it.
 */
export const isOpenIn = (shared: string) => `${shared}.shared_at <= now()`

/**
 * Who may see a post, as SQL over `post`. The one definition: can() and every list use it.
 * Its author always does. Others do while they are in a circle it has opened in, once it was looked at.
 */
export function maySeePost(viewer: Viewer): string {
  return `(post.id in (
    select own.id from post own where own.author_id = ${viewer}
    union all
    select shared.post_id from post_circle shared
      join circle_member viewer on viewer.circle_id = shared.circle_id
     where viewer.person_id = ${viewer} and viewer.removed_at is null and ${isOpenIn('shared')}
  ) and ${isSafeFor({ kind: 'post', id: 'post.id', author: 'post.author_id' }, viewer)})`
}
