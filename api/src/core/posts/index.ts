import type { CircleId, Happened, Input, MediaId, PersonId, Post, PostId } from '@anvaya/shared'
import { holdOwnChild } from '../../access/own-child'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { holdEveryPlaceOf, isLeftBehind, isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { orUnusable } from '../letters'
import type { Letters } from '../letters'
import type { MediaDoor } from '../media'
import { isTakenOut } from '../safety'
import type { Checking } from '../safety'
import { isStillToCome } from './happened'
import { readPosts } from './reading'

export { happened, happenedOn, isStillToCome } from './happened'
export { readPosts } from './reading'

export interface PostsNeeds {
  db: DatabasePort
  media: Pick<MediaDoor, 'drop' | 'emptyTrash'>
  contentsOf: Letters['contentsOf']
  safety: Pick<Checking, 'mark' | 'settled'>
}

/** What people write for themselves and their circles. Owns: post, post_circle, post_media. */
export function createPosts({ db, media, contentsOf, safety }: PostsNeeds) {
  async function see(viewer: PersonId, postId: PostId, on: DatabasePort = db): Promise<Post | null> {
    const [post] = await readPosts(on, viewer, [postId])
    return post ?? null
  }

  /** As it is once it was looked at, or while it still is. */
  async function checked(author: PersonId, changed: Post | Refused | 'left_circle') {
    if (typeof changed === 'string' || changed.circles?.length === 0) return changed
    await safety.settled({ kind: 'post', id: changed.id })
    return (await see(author, changed.id)) ?? 'not_found'
  }

  async function holdToChange(tx: DatabasePort, author: PersonId, postId: PostId) {
    const post = (await hold(tx, postId)) ? await see(author, postId, tx) : null
    if (!post) return 'not_found'
    return (await isLeftBehind(tx, author, { postId })) ? 'left_circle' : post
  }

  return {
    see: (viewer: PersonId, postId: PostId) => see(viewer, postId),

    /** Nothing is made unless all of it can be as asked. */
    async create(author: PersonId, input: Input<'createPost'>, sending?: Sending) {
      const { text, happened, circleIds, forChildId } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const create = async (tx: DatabasePort): Promise<Post | Refused> => {
        if (!(await holdOwnChild(tx, author, { forChildId, circleIds }))) return 'not_found'
        if (!(await isStillIn(tx, author, circleIds))) return 'invalid_request'
        await mustStillBeHere(tx, author)
        const { mediaIds, textFrom } = await contentsOf(tx, author, input)
        const [post] = await tx.query<{ id: PostId }>(
          `insert into post (author_id, text, text_from, child_id, happened_year, happened_month, happened_day)
           values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [author, text, textFrom, forChildId ?? null, ...partsOf(happened)],
        )
        if (!post) throw new Error('An insert returned no id')
        await addMedia(tx, post.id, mediaIds)
        await shareWith(tx, post.id, circleIds)
        await safety.mark(tx, { kind: 'post', id: post.id })
        return (await see(author, post.id, tx)) ?? 'not_found'
      }
      const created = await db.transaction(onceOnly(sending, create)).catch(orUnusable)
      if (input.draftId !== undefined) media.emptyTrash()
      return checked(author, created)
    },

    /**
     * What isn't sent stays as it is, and so does its place on every timeline. `left_circle` while it is shared with a
     * circle its author is no longer in.
     */
    async change(author: PersonId, { postId, text, happened, forChildId }: Input<'changePost'>) {
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const changed = await db.transaction(async (tx) => {
        await holdEveryPlaceOf(tx, author)
        if (!(await holdOwnChild(tx, author, { forChildId, circleIds: [] }))) return 'not_found'
        const before = await holdToChange(tx, author, postId)
        if (typeof before === 'string') return before
        const wanted = { ...before, ...(text !== undefined && { text }), ...(happened !== undefined && { happened }) }
        if (wanted.text === null && before.media.length === 0) return 'invalid_request'
        await correct(tx, wanted)
        if (forChildId !== undefined) {
          await tx.query('update post set child_id = $2 where id = $1', [postId, forChildId])
        }
        await safety.mark(tx, { kind: 'post', id: postId })
        return (await see(author, postId, tx)) ?? 'not_found'
      })
      return checked(author, changed)
    },

    /** Its pictures and voices go with it. False when somebody else deleted it a moment ago. */
    async remove(postId: PostId): Promise<boolean> {
      const removed = await db.transaction(async (tx) => {
        if (!(await hold(tx, postId))) return false
        const files = await tx.query<{ id: MediaId }>(
          'select media_id as id from post_media where post_id = $1 order by media_id',
          [postId],
        )
        await tx.query('delete from post where id = $1', [postId])
        for (const { id } of files) await media.drop(tx, id)
        return true
      })
      media.emptyTrash()
      return removed
    },

    /** Sharing it again changes nothing, not even when it arrived. */
    async share(author: PersonId, { postId, circleId }: Input<'sharePost'>): Promise<'shared' | 'taken_out' | Refused> {
      const which = { kind: 'post', id: postId } as const
      const shared = await db.transaction(async (tx) => {
        if (!(await isStillIn(tx, author, [circleId]))) return 'invalid_request'
        if (!(await hold(tx, postId))) return 'not_found'
        if (await isTakenOut(tx, which, [circleId])) return 'taken_out'
        await shareWith(tx, postId, [circleId])
        await safety.mark(tx, which)
        return 'shared'
      })
      if (shared === 'shared') await safety.settled(which)
      return shared
    },

    /** Also from a circle its author has left. */
    async unshare({ postId, circleId }: Input<'unsharePost'>): Promise<void> {
      await db.query('delete from post_circle where post_id = $1 and circle_id = $2', [postId, circleId])
    },
  }
}

/** For an account that closes. Their files are still there, and nothing uses them any more. */
export async function forgetPostsOf(tx: DatabasePort, author: PersonId): Promise<void> {
  await tx.query('delete from post where author_id = $1', [author])
}

type Refused = 'not_found' | 'invalid_request'
export type Posts = ReturnType<typeof createPosts>

/** So it can't be deleted halfway through. */
async function hold(tx: DatabasePort, postId: PostId): Promise<boolean> {
  return (await tx.query('select 1 from post where id = $1 for update', [postId])).length > 0
}

async function correct(tx: DatabasePort, { id, text, happened }: Post): Promise<void> {
  await tx.query(
    `update post set text = $2, text_from = case when $2::text is not null then text_from end,
            happened_year = $3, happened_month = $4, happened_day = $5,
            changed = changed or (text, happened_year, happened_month, happened_day)
              is distinct from ($2::text, $3::integer, $4::integer, $5::integer)
      where id = $1`,
    [id, text, ...partsOf(happened)],
  )
}

const partsOf = (happened: Happened | null) => [happened?.year ?? null, happened?.month ?? null, happened?.day ?? null]

async function addMedia(tx: DatabasePort, postId: PostId, mediaIds: MediaId[]): Promise<void> {
  await tx.query(
    `insert into post_media (post_id, media_id, place)
     select $1, chosen.id, chosen.place - 1 from unnest($2::uuid[]) with ordinality as chosen (id, place)`,
    [postId, mediaIds],
  )
}

async function shareWith(tx: DatabasePort, postId: PostId, circleIds: CircleId[]): Promise<void> {
  await tx.query(
    `insert into post_circle (post_id, circle_id) select $1, unnest($2::uuid[])
     on conflict (post_id, circle_id) do nothing`,
    [postId, circleIds],
  )
}
