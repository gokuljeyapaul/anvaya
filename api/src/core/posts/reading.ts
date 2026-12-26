import type { PersonId, Post } from '@anvaya/shared'
import { maySeePost } from '../../access/seeing-posts'
import type { DatabasePort } from '../../integrations/ports'
import { sharedCheck } from '../../access/safe'
import { forChild, leaveOutNulls } from '../for-child'
import type { Found } from '../for-child'
import { MEDIA } from '../media'
import { named } from '../named'
import { waitsOf } from '../sharing'
import { isoTime } from '../time'
import { happened } from './happened'

/** Posts as one person may see them, in no particular order. Any they may not see are left out. */
export async function readPosts(db: DatabasePort, viewer: PersonId, postIds: string[]): Promise<Post[]> {
  const posts = await db.query<Found<Post>>(
    `select post.id, ${named('author')} as author, post.text, post.changed,
            post.text_from as "textFrom",
            ${forChild('post', '$1')} as "forChild",
            ${sharedCheck('post', '$1')} as check, ${happened('post')} as happened, case when post.author_id = $1 then ${isoTime('post.created_at')} end as "createdAt",
            ${waitsOf('post', 'post.author_id = $1')} as waits,
            (select coalesce(json_agg(one order by one.place), '[]')
               from (select ${MEDIA}, place from media join post_media on media_id = id where post_id = post.id) one
            ) as media,
            case when post.author_id = $1 then
              (select coalesce(json_agg(circle_id order by shared_at, circle_id), '[]')
                 from post_circle where post_id = post.id) end as circles
       from post join person author on author.id = post.author_id
      where post.id = any($2::uuid[]) and ${maySeePost('$1')}`,
    [viewer, postIds],
  )
  return posts.map(leaveOutNulls)
}
