import type { Circle, GatheringCard } from '@anvaya/shared'
import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { send } from './circles'
import type { Someone } from './circles'
import type { Media } from './media'
import { must } from './people'
import type { World } from './world'

export interface Happened {
  year: number
  month?: number
  day?: number
}
/** The child something was posted for, by the name they have now. Their id is for their own adult only. */
export interface ForChild {
  name: string
  childId?: string
}
export interface Post {
  id: string
  author: { personId: string; name: string }
  text: string | null
  media: Media[]
  happened: Happened | null
  /** Null for everyone but its author, like `circles`. */
  createdAt: string | null
  circles: string[] | null
  /** Whether its words or its date were corrected since. Never says when. */
  changed: boolean
  /** Left out when it is for nobody in particular. */
  forChild?: ForChild
  /** Where AI got the words, before their writer corrected them. Left out when somebody typed them. */
  textFrom?: 'speech' | 'pages'
  /** For its author only, while others can't see it yet. */
  waits?: { circleId: string; opensAt: string }[]
}
export interface Entry {
  id: string
  kind: string
  arrivedAt: string
  happened: Happened | null
  from: { personId: string; name: string }
  circles: { id: string; name: string }[]
  private: boolean
  /** Somebody else's, and not opened or heard yet by the person looking. */
  isNew: boolean
  post: Post | null
  turn: { threadId: string; turnId: string; forChild?: ForChild } | null
  /** Only of a question with everything that belongs to it, which is one entry. */
  gathering?: GatheringCard
}
export interface Page {
  items: Entry[]
  next: string | null
}
export interface Paging {
  before?: string
  limit?: unknown
  order?: string
  /** Days such as 1974-06-02, both included. */
  from?: string
  to?: string
}
type Home = Pick<Circle, 'id'>

export const createPost = (call: Call, post: object) =>
  send<Post>(call, 'createPost', { text: null, mediaIds: [], happened: null, circleIds: [], ...post })
export const seePost = (call: Call, postId: string) => send<Post>(call, 'seePost', { postId })
/** What isn't named stays as it was. */
export const changePost = (call: Call, postId: string, what: object) =>
  send<Post>(call, 'changePost', { postId, ...what })
/** Their own, newest first. */
export const seePosts = (call: Call, which: Paging & { private?: boolean } = {}) =>
  send<{ items: Post[]; next: string | null }>(call, 'seePosts', { ...which })
/** Everything their adult posted for one child, newest first. */
export const seeChildPosts = (call: Call, childId: string, paging: Paging = {}) =>
  send<{ items: Post[]; next: string | null }>(call, 'seeChildPosts', { childId, ...paging })
export const deletePost = (call: Call, postId: string) => send<object>(call, 'deletePost', { postId })
export interface Sharing {
  people: { personId: string; name: string | null }[]
  hasChild: boolean
  isShared: boolean
  opensAt: string | null
  mark: string
}
export const seePostSharing = (call: Call, postId: string, { id }: Home) =>
  send<Sharing>(call, 'seePostSharing', { postId, circleId: id })
/** Looks first at who will see it, as every screen does. */
export async function sharePost(call: Call, postId: string, circle: Home) {
  return sharePostWith(call, postId, circle, markIn(await seePostSharing(call, postId, circle)))
}
export const sharePostWith = (call: Call, postId: string, { id }: Home, mark: string) =>
  send<object>(call, 'sharePost', { postId, circleId: id, mark })
/** Somebody who is shown nothing makes something up. */
export const markIn = (seen: Result<Sharing>) => (seen.ok ? seen.data.mark : 'made-up')
export const unsharePost = (call: Call, postId: string, { id }: Home) =>
  send<object>(call, 'unsharePost', { postId, circleId: id })
export const seeTimeline = (call: Call, paging: Paging = {}) => send<Page>(call, 'seeTimeline', { ...paging })
export const seeCircleTimeline = (call: Call, { id }: Home, paging: Paging = {}) =>
  send<Page>(call, 'seeCircleTimeline', { circleId: id, ...paging })

/** Writes something, for these circles only. Gives back its id. */
export async function writes(call: Call, text: string, circles: Home[] = [], more: object = {}): Promise<string> {
  return must(await createPost(call, { text, circleIds: circles.map(({ id }) => id), ...more })).id
}

/** What each entry is, as short as possible: the words of a post, or the kind of anything else. */
export const wordsOf = ({ items }: Pick<Page, 'items'>) => items.map(({ kind, post }) => post?.text ?? kind)
export const sees = async (call: Call, paging?: Paging) => wordsOf(must(await seeTimeline(call, paging)))
export const seesIn = async (call: Call, circle: Home, paging?: Paging) =>
  wordsOf(must(await seeCircleTimeline(call, circle, paging)))

export async function joins(world: World, circle: Home, { id }: Pick<Someone, 'id'>): Promise<void> {
  await world.db.query(
    `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')
     on conflict (circle_id, person_id) do update set removed_at = null`,
    [circle.id, id],
  )
}

/** Every page until the end, with something happening after each one. */
export async function everyPage(
  see: (paging: Paging) => Promise<Result<Page>>,
  paging: Paging,
  between: () => Promise<unknown> = () => Promise.resolve(),
): Promise<Page[]> {
  const pages = [must(await see(paging))]
  for (let next = pages[0]?.next; typeof next === 'string'; next = pages.at(-1)?.next) {
    await between()
    pages.push(must(await see({ ...paging, before: next })))
    expect(pages.length, 'pages').toBeLessThan(60)
  }
  return pages
}

/**
 * As if everything so far had arrived within one millisecond. Postgres counts microseconds and JavaScript doesn't,
 * so `apart` is how many microseconds lie between one thing and the next.
 */
export async function inOneMillisecond(db: PGlite, apart: number): Promise<void> {
  const { rows } = await db.query<{ table: string; column: string }>(
    `select quote_ident(table_name) as table, quote_ident(column_name) as column from information_schema.columns
      where table_schema = 'public' and data_type like 'timestamp%'
        and (table_name = 'turn' or table_name ~ '(^|_)(post|entry|timeline)')`,
  )
  for (const { table, column } of rows) {
    await db.exec(`
      update ${table} set ${column} = timestamptz '2026-01-02 03:04:05.678Z' + place * ${String(apart)} * interval '1 microsecond'
        from (select ctid as row, row_number() over (order by ${column} desc) as place from ${table}) placed
       where ${table}.ctid = placed.row and ${column} is not null`)
  }
}
