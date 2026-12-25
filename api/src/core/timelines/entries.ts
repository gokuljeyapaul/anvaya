import type { ChildId, CircleId, Entry, Input, PersonId } from '@anvaya/shared'
import { heardSince, mayHear } from '../../access/hearing'
import { maySeeLetter } from '../../access/seeing-letters'
import { maySeeMemory } from '../../access/seeing-memories'
import { maySeePost } from '../../access/seeing-posts'
import type { DatabasePort } from '../../integrations/ports'
import { named } from '../named'
import { happened, happenedOn } from '../posts'
import { isoTime } from '../time'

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
  from: Place | null
  count: number
}

/** Someone's own arrived when they made it. Another's did when it first reached a circle they are in now. */
const arrived = (table: 'post' | 'memory', maker: 'author_id' | 'owner_id') => `
  case when $2::uuid is null and ${table}.${maker} = $1 then ${table}.created_at else (
    select min(shared.shared_at) from ${table}_circle shared
      join circle_member mine on mine.circle_id = shared.circle_id and mine.person_id = $1 and mine.removed_at is null
     where shared.${table}_id = ${table}.id and ($2::uuid is null or shared.circle_id = $2)) end`

/** JavaScript would lose the last three digits, and so skip or repeat entries that arrived together. */
const EXACTLY = `to_char(arrived_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

/** For its sender when they sent it, and for its reader when it landed. On a circle's timeline only when it is for everyone. */
const LETTERS = `
  select letter.id, 'letter' as kind, case when letter.from_id = $1 then letter.sent_at else (
           select lands_at from letter_delivery where letter_id = letter.id and person_id = $1) end as arrived_at,
         null::json as happened, null::integer as happened_on, letter.from_id,
         case when letter.to_everyone then letter.circle_id end as circle_id
    from letter
   where ${maySeeLetter('$1', '$8')} and ($2::uuid is null or (letter.to_everyone and letter.circle_id = $2))`

const POSTS = `
  select post.id, 'post' as kind, ${arrived('post', 'author_id')} as arrived_at, ${happened('post')} as happened,
         ${happenedOn('post')} as happened_on, post.author_id as from_id, null::uuid as circle_id
    from post
   where ${maySeePost('$1')}
     and ($2::uuid is null or exists (select 1 from post_circle where post_id = post.id and circle_id = $2))`

const MEMORIES = `
  select memory.id, 'memory' as kind, ${arrived('memory', 'owner_id')} as arrived_at, ${happened('memory')} as happened,
         ${happenedOn('memory')} as happened_on, memory.owner_id as from_id, null::uuid as circle_id
    from memory
   where ${maySeeMemory('$1')}
     and ($2::uuid is null or exists (select 1 from memory_circle where memory_id = memory.id and circle_id = $2))`

/** Where the last thing in it that they may hear brought it. Every thread of a gathering has the same asker and circle. */
const GATHERINGS = `
  select gathering_id, 'gathering', max(arrived_at), null::json, null::integer, asked_by, circle_id
    from (select thread.gathering_id, thread.asked_by, thread.circle_id, ${heardSince('$1')} as arrived_at
            from turn join thread on thread.id = turn.thread_id
           where ${mayHear('$1')} and ($2::uuid is null or thread.circle_id = $2)) heard
   where $10::timestamptz is null or arrived_at <= $10
   group by gathering_id, asked_by, circle_id`

const OWN_MEMORIES = `${MEMORIES} and memory.owner_id = $1`
const OWN_POSTS = `${POSTS} and post.author_id = $1`

const SHOWN = {
  everything: [POSTS, MEMORIES, GATHERINGS, LETTERS].join(' union all '),
  letters: LETTERS,
  memories: MEMORIES,
  own_memories: OWN_MEMORIES,
  private_memories: `${OWN_MEMORIES} and not exists (select 1 from memory_circle where memory_id = memory.id)`,
  own_posts: OWN_POSTS,
  child_posts: `${OWN_POSTS} and post.child_id = $9`,
  private_posts: `${OWN_POSTS} and not exists (select 1 from post_circle where post_id = post.id)`,
}

/** Which circles the entries on this page are shared with. */
const SHARED = `
  select post_id as id, circle_id from post_circle where post_id in (select id from page)
  union all
  select memory_id, circle_id from memory_circle where memory_id in (select id from page)`

/** The newest first, in one question to the database however many there are. */
export async function readEntries(db: DatabasePort, wanted: Wanted): Promise<EntryRow[]> {
  const { viewer, circleId, childId, order, show, now, from, count } = wanted
  const [happenedOnDay, arrivedAt, id, upTo] = from ?? []
  // Not every kind asks for the time, a child or what had arrived, and Postgres refuses a parameter that nothing mentions.
  return db.query<EntryRow>(
    `with clock as (select $8::timestamptz, $9::uuid, $10::timestamptz),
     entry as (${SHOWN[show]}),
     sorted as (select *, case when $3 = 'happened' then happened_on else 0 end as first from entry),
     page as (
       select * from sorted
        where first is not null and arrived_at is not null
          and ($4::integer is null or (first, arrived_at, id) < ($4, $5::timestamptz, $6::uuid))
        order by first desc, arrived_at desc, id desc limit $7),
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
            json_build_array(page.first, ${EXACTLY}, page.id) as place
       from page join person sender on sender.id = page.from_id
      order by page.first desc, page.arrived_at desc, page.id desc`,
    [
      viewer,
      circleId,
      order,
      happenedOnDay ?? null,
      arrivedAt ?? null,
      id ?? null,
      count,
      now.toISOString(),
      childId ?? null,
      upTo ?? null,
    ],
  )
}
