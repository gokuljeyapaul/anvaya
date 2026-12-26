import type { ChildId, CircleId, Entry, Input, PersonId } from '@anvaya/shared'
import { heardSince, mayHear } from '../../access/hearing'
import { maySeeLetter } from '../../access/seeing-letters'
import { maySeeMemory } from '../../access/seeing-memories'
import { isOpenIn, isPostOpenIn, maySeePost } from '../../access/seeing-posts'
import type { DatabasePort } from '../../integrations/ports'
import { named } from '../named'
import { happened, happenedOn } from '../posts'
import { isoTime } from '../time'
import { isNewEntry } from './new'

/** Exactly where an entry is: the day it happened, if that matters, when it arrived, and its id to tell twins apart. */
type Spot = [happened: number, arrived: string, id: string]
/**
 * With when the first entry of the first page arrived. A gathering comes up whenever something is added to it, so the
 * next pages count only what had arrived by then. That way it keeps the place it had, and is neither missed nor there
 * twice. Places from before there were gatherings don't have it.
 */
export type Place = [...Spot, upTo?: string]

export interface EntryRow extends Omit<Entry, 'kind' | 'turn' | 'gathering' | 'post' | 'letter' | 'memory'> {
  /** What is in a gathering is read by itself, and only for one page. */
  kind: 'gathering' | 'post' | 'letter' | 'memory'
  place: Spot
}

/** Everything, or only one kind. The `own_` ones are those the viewer made, and the `private_` ones what nobody else sees. */
export type Shown = keyof typeof SHOWN

/** Such as 1974-06-02. Null for no end. */
export type Days = readonly [from: string | null, to: string | null]

interface Wanted {
  viewer: PersonId
  /** Null for all the viewer's circles, and what they keep for themselves. */
  circleId: CircleId | null
  /** Only for `child_posts`. */
  childId?: ChildId | undefined
  order: Input<'seeTimeline'>['order']
  show: Shown
  /** Which letters have landed by now. */
  now: Date
  /** The last entry already seen. */
  after: Place | null
  /** Only these days, both included. */
  days: Days
  count: number
}

/** The circle whose timeline it is, or null for everything they can see. */
const ASKED = '$2::uuid'

type Maker = 'author_id' | 'owner_id'

/** Whether whoever looks may know that this is shared there. What waits is only for whoever made it. */
const isKnownIn = (shared: string, table: 'post' | 'memory', maker: Maker) =>
  `(${table}.${maker} = $1 or ${table === 'post' ? isPostOpenIn(shared) : isOpenIn(shared)})`
const isIn = (circle: string, table: 'post' | 'memory', maker: Maker) => `(${circle} is null or exists (
  select 1 from ${table}_circle at
   where at.${table}_id = ${table}.id and at.circle_id = ${circle} and ${isKnownIn('at', table, maker)}))`

/** Someone's own arrived when they made it. Another's did when it first opened in a circle they are in now. */
const arrived = (circle: string, table: 'post' | 'memory', maker: Maker) => `
  case when ${circle} is null and ${table}.${maker} = $1 then ${table}.created_at else (
    select min(shared.shared_at) from ${table}_circle shared
      join circle_member mine on mine.circle_id = shared.circle_id and mine.person_id = $1 and mine.removed_at is null
     where shared.${table}_id = ${table}.id and ${isKnownIn('shared', table, maker)}
       and (${circle} is null or shared.circle_id = ${circle})) end`

/** JavaScript would lose the last three digits, and so skip or repeat entries that arrived together. */
const EXACTLY = `to_char(arrived_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

/** For its sender when they sent it, and for its reader when it landed. On a circle's timeline only when it is for everyone. */
const LETTERS = (circle: string) => `
  select letter.id, 'letter' as kind, case when letter.from_id = $1 then letter.sent_at else (
           select lands_at from letter_delivery where letter_id = letter.id and person_id = $1) end as arrived_at,
         null::json as happened, null::integer as happened_on, letter.from_id,
         case when letter.to_everyone then letter.circle_id end as circle_id
    from letter
   where ${maySeeLetter('$1', '$3')} and (${circle} is null or (letter.to_everyone and letter.circle_id = ${circle}))`

const POSTS = (circle: string) => `
  select post.id, 'post' as kind, ${arrived(circle, 'post', 'author_id')} as arrived_at, ${happened('post')} as happened,
         ${happenedOn('post')} as happened_on, post.author_id as from_id, null::uuid as circle_id
    from post
   where ${maySeePost('$1')}
     and ${isIn(circle, 'post', 'author_id')}`

const MEMORIES = (circle: string) => `
  select memory.id, 'memory' as kind, ${arrived(circle, 'memory', 'owner_id')} as arrived_at, ${happened('memory')} as happened,
         ${happenedOn('memory')} as happened_on, memory.owner_id as from_id, null::uuid as circle_id
    from memory
   where ${maySeeMemory('$1')}
     and ${isIn(circle, 'memory', 'owner_id')}`

/** A day begins where the person looking lives. */
const MIDNIGHT = (day: string) =>
  `(${day})::timestamp at time zone coalesce((select time_zone from person where id = $1), 'UTC')`
const UP_TO_THAT_DAY = `($4::date is null or arrived_at < ${MIDNIGHT('$4::date + 1')})`

/**
 * Where the last thing in it that they may hear, up to the last of these days, brought it. Every thread of a gathering
 * has the same asker and circle.
 */
const GATHERINGS = (circle: string) => `
  select gathering_id, 'gathering', max(arrived_at), null::json, null::integer, asked_by, circle_id
    from (select thread.gathering_id, thread.asked_by, thread.circle_id, ${heardSince('$1')} as arrived_at
            from turn join thread on thread.id = turn.thread_id
           where ${mayHear('$1')} and (${circle} is null or thread.circle_id = ${circle})) heard
   where ($5::timestamptz is null or arrived_at <= $5) and ${UP_TO_THAT_DAY}
   group by gathering_id, asked_by, circle_id`

const OWN_MEMORIES = `${MEMORIES(ASKED)} and memory.owner_id = $1`
const OWN_POSTS = `${POSTS(ASKED)} and post.author_id = $1`

const everythingIn = (circle: string) =>
  [POSTS, MEMORIES, GATHERINGS, LETTERS].map((of) => of(circle)).join(' union all ')

const SHOWN = {
  everything: everythingIn(ASKED),
  letters: LETTERS(ASKED),
  memories: MEMORIES(ASKED),
  own_memories: OWN_MEMORIES,
  private_memories: `${OWN_MEMORIES} and not exists (select 1 from memory_circle where memory_id = memory.id)`,
  own_posts: OWN_POSTS,
  child_posts: `${OWN_POSTS} and post.child_id = $11`,
  private_posts: `${OWN_POSTS} and not exists (select 1 from post_circle where post_id = post.id)`,
}

const AS_NUMBER = (day: string) => `to_char(${day}::date, 'YYYYMMDD')::integer`
/** June 1974 is 19740600, so it comes before each of its days, and is found by any of them. */
const IN_THESE_DAYS = `case when $6 = 'happened'
  then ($12::date is null or first >= ${AS_NUMBER('$12')}
        or first in (${AS_NUMBER('$12')} / 100 * 100, ${AS_NUMBER('$12')} / 10000 * 10000))
   and ($4::date is null or first <= ${AS_NUMBER('$4')})
  else ($12::date is null or arrived_at >= ${MIDNIGHT('$12::date')})
   and ${UP_TO_THAT_DAY} end`

/** Which circles the entries on this page are shared with. */
const SHARED = `
  select post.id, circle_id from post_circle at join post on post.id = at.post_id
   where post.id in (select id from page) and ${isKnownIn('at', 'post', 'author_id')}
  union all
  select memory.id, circle_id from memory_circle at join memory on memory.id = at.memory_id
   where memory.id in (select id from page) and ${isKnownIn('at', 'memory', 'owner_id')}`

/** The newest first, in one question to the database however many there are. */
export async function readEntries(db: DatabasePort, wanted: Wanted): Promise<EntryRow[]> {
  const { viewer, circleId, childId, order, show, now, after, days, count } = wanted
  const [happenedOnDay, arrivedAt, id, upTo] = after ?? []
  // Not every kind asks for the time, a child or what had arrived, and Postgres refuses a parameter that nothing mentions.
  return db.query<EntryRow>(
    `with clock as (select $3::timestamptz, $11::uuid, $5::timestamptz),
     entry as (${SHOWN[show]}),
     sorted as (select *, case when $6 = 'happened' then happened_on else 0 end as first from entry),
     page as (
       select * from sorted
        where first is not null and arrived_at is not null and ${IN_THESE_DAYS}
          and ($7::integer is null or (first, arrived_at, id) < ($7, $8::timestamptz, $9::uuid))
        order by first desc, arrived_at desc, id desc limit $10),
     shared as (${SHARED})
     select page.id, page.kind, ${isoTime('page.arrived_at')} as "arrivedAt", page.happened,
            ${named('sender')} as "from",
            (select coalesce(json_agg(json_build_object('id', circle.id, 'name', circle.name)
                                      order by circle.name, circle.id), '[]')
               from circle join circle_member mine on mine.circle_id = circle.id
              where mine.person_id = $1 and mine.removed_at is null
                and (circle.id = page.circle_id
                     or circle.id in (select shared.circle_id from shared where shared.id = page.id))
            ) as circles,
            page.kind in ('post', 'memory') and not exists (select 1 from shared where shared.id = page.id) as private,
            ${isNewEntry('page', '$1')} as "isNew",
            json_build_array(page.first, ${EXACTLY}, page.id) as place
       from page join person sender on sender.id = page.from_id
      order by page.first desc, page.arrived_at desc, page.id desc`,
    [
      viewer,
      circleId,
      now.toISOString(),
      days[1],
      upTo ?? null,
      order,
      happenedOnDay ?? null,
      arrivedAt ?? null,
      id ?? null,
      count,
      childId ?? null,
      days[0],
    ],
  )
}

/** When the newest came that this person can see on the timeline of each, exactly as `arrivedAt` of its first entry. */
export async function lastArrivedIn(
  db: DatabasePort,
  viewer: PersonId,
  circleIds: CircleId[],
  now: Date,
): Promise<Map<CircleId, string | null>> {
  const found = await db.query<{ id: CircleId; at: string | null }>(
    `with clock as (select $3::timestamptz, $4::date, $5::timestamptz)
     select wanted.id, ${isoTime('newest.at')} as at from unnest($2::uuid[]) as wanted (id)
      cross join lateral (select max(arrived_at) as at from (${everythingIn('wanted.id')}) entry) newest`,
    [viewer, circleIds, now.toISOString(), null, null],
  )
  return new Map(found.map(({ id, at }) => [id, at]))
}
