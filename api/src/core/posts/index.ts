import type { ChildId, Happened, Input, MediaId, PersonId, Post, PostId } from '@anvaya/shared'
import { whyNotForChild } from '../../access/own-child'
import type { NotForChild } from '../../access/own-child'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { peopleWhoSee, tellNew, whileWatched } from '../../access/sight'
import { holdEveryPlaceOf, isLeftBehind, isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { orUnusable } from '../letters'
import type { Letters } from '../letters'
import type { MediaDoor } from '../media'
import type { Checking } from '../safety'
import { isAllowedWhereItIs } from '../sharing'
import type { Waiting } from '../sharing'
import { isStillToCome } from './happened'
import { readPosts } from './reading'

export { happened, happenedOn, isStillToCome } from './happened'
export { readPosts } from './reading'

export interface PostsNeeds {
  db: DatabasePort
  media: Pick<MediaDoor, 'drop' | 'emptyTrash'>
  contentsOf: Letters['contentsOf']
  safety: Pick<Checking, 'mark' | 'settled'>
  waiting: Pick<Waiting, 'shareNew' | 'waitAnew'>
}

/** What people write for themselves and their circles. Owns: post, post_media. */
export function createPosts({ db, media, contentsOf, safety, waiting }: PostsNeeds) {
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

  async function holdToChange(tx: DatabasePort, author: PersonId, { postId, forChildId }: Input<'changePost'>) {
    const notForChild = await whyNotForChild(tx, author, { forChildId, circleIds: [] })
    if (notForChild) return notForChild
    // A memory is held before what is in it, as when it is changed itself.
    if (forChildId) await memoriesWith(tx, author, postId, 'order by id for update')
    const post = (await hold(tx, postId)) ? await see(author, postId, tx) : null
    if (!post) return 'not_found'
    if (await isLeftBehind(tx, author, { postId })) return 'left_circle'
    return !forChildId || (await isAllowedWhereItIs(tx, postId, forChildId)) ? post : 'child_not_allowed_here'
  }

  /** Its words, its date and whom it is for. What others can see of it then waits as it has to. */
  async function rewrite(tx: DatabasePort, author: PersonId, wanted: Post, forChildId: ChildId | null | undefined) {
    const isOther = await correct(tx, wanted)
    const isNamedAnew = await isForAnother(tx, wanted.id, forChildId)
    if (isNamedAnew || isOther) await waiting.waitAnew(tx, { kind: 'post', id: wanted.id })
    if (!isNamedAnew) return
    // Whoever still sees it has the nickname on their screen.
    await tellNew(tx, await peopleWhoSee(tx, [{ kind: 'post', id: wanted.id }]))
    if (!forChildId) return
    // Their own memories hold something for a child from now on, so they wait like the post.
    for (const { id } of await memoriesWith(tx, author, wanted.id)) await waiting.waitAnew(tx, { kind: 'memory', id })
  }

  return {
    see: (viewer: PersonId, postId: PostId) => see(viewer, postId),

    /** Nothing is made unless all of it can be as asked. */
    async create(author: PersonId, input: Input<'createPost'>, sending?: Sending) {
      const { text, happened, circleIds, forChildId } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const create = async (tx: DatabasePort): Promise<Post | Refused> => {
        const notForChild = await whyNotForChild(tx, author, { forChildId, circleIds })
        if (notForChild) return notForChild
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
        await waiting.shareNew(tx, { kind: 'post', id: post.id }, circleIds)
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
    async change(author: PersonId, input: Input<'changePost'>) {
      const { postId, text, happened, forChildId } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const changed = await db.transaction(async (tx) => {
        await holdEveryPlaceOf(tx, author)
        const before = await holdToChange(tx, author, input)
        if (typeof before === 'string') return before
        const wanted = { ...before, ...(text !== undefined && { text }), ...(happened !== undefined && { happened }) }
        if (wanted.text === null && before.media.length === 0) return 'invalid_request'
        await rewrite(tx, author, wanted, forChildId)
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
        await whileWatched(tx, [{ kind: 'post', id: postId }], () =>
          tx.query('delete from post where id = $1', [postId]),
        )
        for (const { id } of files) await media.drop(tx, id)
        return true
      })
      media.emptyTrash()
      return removed
    },
  }
}

/** For an account that closes. Their files are still there, and nothing uses them any more. */
export async function forgetPostsOf(tx: DatabasePort, author: PersonId): Promise<void> {
  await tx.query('delete from post where author_id = $1', [author])
}

type Refused = NotForChild | 'invalid_request'
export type Posts = ReturnType<typeof createPosts>

/** So it can't be deleted halfway through. */
async function hold(tx: DatabasePort, postId: PostId): Promise<boolean> {
  return (await tx.query('select 1 from post where id = $1 for update', [postId])).length > 0
}

const memoriesWith = (tx: DatabasePort, owner: PersonId, postId: PostId, held = '') =>
  tx.query<{ id: string }>(
    `select id from memory where owner_id = $1 and id in (select memory_id from memory_thing where post_id = $2) ${held}`,
    [owner, postId],
  )

/** Whether that changed anything. */
async function correct(tx: DatabasePort, { id, text, happened }: Post): Promise<boolean> {
  const corrected = await tx.query(
    `update post set text = $2, text_from = case when $2::text is not null then text_from end,
            happened_year = $3, happened_month = $4, happened_day = $5, changed = true, changes = changes + 1
      where id = $1 and (text, happened_year, happened_month, happened_day)
              is distinct from ($2::text, $3::integer, $4::integer, $5::integer) returning 1`,
    [id, text, ...partsOf(happened)],
  )
  return corrected.length > 0
}

/** Whether it is for another child than before, or for none any more. */
async function isForAnother(tx: DatabasePort, postId: PostId, childId: ChildId | null | undefined): Promise<boolean> {
  if (childId === undefined) return false
  const changed = await tx.query(
    'update post set child_id = $2, changes = changes + 1 where id = $1 and child_id is distinct from $2 returning 1',
    [postId, childId],
  )
  return changed.length > 0
}

const partsOf = (happened: Happened | null) => [happened?.year ?? null, happened?.month ?? null, happened?.day ?? null]

async function addMedia(tx: DatabasePort, postId: PostId, mediaIds: MediaId[]): Promise<void> {
  await tx.query(
    `insert into post_media (post_id, media_id, place)
     select $1, chosen.id, chosen.place - 1 from unnest($2::uuid[]) with ordinality as chosen (id, place)`,
    [postId, mediaIds],
  )
}
