import type { CircleId, Input, NewsItem, Output, PersonId, ThreadId } from '@anvaya/shared'
import { heardSince, mayHear, sideOf } from '../../access/hearing'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import { forChild, leaveOutNulls } from '../for-child'
import type { Found } from '../for-child'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'

const AT = microseconds('arrived_at')

/**
 * What others have said that is new to $1, as SQL beside `WHEN_AND_HEARD`: they haven't heard it, and it came since they
 * are in the circle. Between them and somebody else it waits for them, however long ago that was. The same rule for
 * posts, letters and memories is in timelines/new.ts.
 */
export const IS_UNHEARD = `(turn.author_id <> $1 and (heard.heard_at is null or arrived_at > heard.heard_at)
  and ($1 in (thread.asked_by, thread.teller_id) or exists (
    select 1 from circle_member mine
     where mine.circle_id = thread.circle_id and mine.person_id = $1 and arrived_at > mine.came_at)))`
const IS_NEW = `${IS_UNHEARD} and ${mayHear('$1')}`
export const WHEN_AND_HEARD = `
       cross join lateral (select ${heardSince('$1')} as arrived_at) reached
       left join heard on heard.thread_id = thread.id and heard.person_id = $1`

/** Those that have something in the news of this person. */
export async function circlesWithNews(db: DatabasePort, viewer: PersonId): Promise<Set<CircleId>> {
  const found = await db.query<{ id: CircleId }>(
    `select distinct thread.circle_id as id from turn join thread on thread.id = turn.thread_id ${WHEN_AND_HEARD}
      where ${IS_NEW}`,
    [viewer],
  )
  return new Set(found.map(({ id }) => id))
}

/** What others have said that this person may hear and hasn't yet, by when it reached them, the last first. Null when `before` is no place in it. */
export async function newsFor(
  db: DatabasePort,
  viewer: PersonId,
  { before, limit }: Input<'seeNews'>,
): Promise<Output<'seeNews'> | null> {
  const from = placeIn(before)
  if (from === undefined) return null
  const rows = await db.query<Found<Omit<NewsItem, 'sideOf'>> & { sideOf: ThreadId | null } & Place>(
    `select turn.kind, circle.id as "circleId", circle.name as "circleName", thread.id as "threadId",
            turn.id as "turnId", json_build_object('personId', author.id, 'name', coalesce(called.name, author.name)) as "from",
            ${forChild('turn', '$1')} as "forChild", ${isoTime('arrived_at')} as "arrivedAt", turn.id, ${AT}::text as at,
            ${sideOf('$1')} as "sideOf"
       from turn
       join thread on thread.id = turn.thread_id
       join circle on circle.id = thread.circle_id ${WHEN_AND_HEARD}
       join person author on author.id = turn.author_id
       left join call_name called
         on called.circle_id = circle.id and called.caller_id = $1 and called.person_id = author.id
      where ${IS_NEW} and ($2::bigint is null or (${AT}, turn.id) < ($2::bigint, $3::uuid))
      order by ${AT} desc, turn.id desc limit $4`,
    [viewer, from?.at ?? null, from?.id ?? null, limit + 1],
  )
  const { shown, next } = pageFrom(rows, limit)
  return {
    items: shown.map(({ sideOf: near, ...item }) => ({ ...leaveOutNulls(item), ...(near && { sideOf: near }) })),
    next,
  }
}

/**
 * They have heard this thread up to this turn. Whatever reached them later stays new, and nothing they heard before is
 * new again. Null when the turn isn't one they may hear in it.
 */
export function markHeard(
  db: DatabasePort,
  listener: PersonId,
  { threadId, turnId }: Input<'markHeard'>,
): Promise<'heard' | 'not_found' | null> {
  return db.transaction(async (tx) => {
    if (!(await stillMay(tx, listener, 'hear', { kind: 'thread', id: threadId }))) return 'not_found'
    const marked = await tx.query(
      `insert into heard (person_id, thread_id, heard_at)
       select $1, thread.id, ${heardSince('$1')} from turn join thread on thread.id = turn.thread_id
        where thread.id = $2 and turn.id = $3 and ${mayHear('$1')}
       on conflict (thread_id, person_id) do update set heard_at = greatest(heard.heard_at, excluded.heard_at)
       returning 1`,
      [listener, threadId, turnId],
    )
    return marked.length > 0 ? 'heard' : null
  })
}
