import { isSafeFor } from './safe'
import type { Viewer } from './viewer'

/**
 * Who may see a post, as SQL over `post`. The one definition: can() and every list use it.
 * Its author always does. Others do while they are in a circle it is shared with, once it was looked at.
 */
export function maySeePost(viewer: Viewer): string {
  return `(post.id in (
    select own.id from post own where own.author_id = ${viewer}
    union all
    select shared.post_id from post_circle shared
      join circle_member viewer on viewer.circle_id = shared.circle_id
     where viewer.person_id = ${viewer} and viewer.removed_at is null
  ) and ${isSafeFor({ kind: 'post', id: 'post.id', author: 'post.author_id' }, viewer)})`
}
