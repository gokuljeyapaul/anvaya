import type { Input, NewsItem, Output, PersonId, ThreadId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'

const AT = microseconds('turn.created_at')

/** What others have said that this person may hear and hasn't yet, newest first. Null when `before` is no place in it. */
export async function newsFor(
  db: DatabasePort,
  viewer: PersonId,
  { before, limit }: Input<'seeNews'>,
): Promise<Output<'seeNews'> | null> {
  const from = placeIn(before)
  if (from === undefined) return null
  const rows = await db.query<NewsItem & Place>(
    `select turn.kind, circle.id as "circleId", circle.name as "circleName", thread.id as "threadId",
            turn.id as "turnId", coalesce(called.name, author.name) as "from",
            ${isoTime('turn.created_at')} as "createdAt", turn.id, ${AT}::text as at
       from turn
       join thread on thread.id = turn.thread_id
       join circle on circle.id = thread.circle_id
       join person author on author.id = turn.author_id
       left join call_name called
         on called.circle_id = circle.id and called.caller_id = $1 and called.person_id = author.id
       left join heard on heard.thread_id = thread.id and heard.person_id = $1
      where turn.author_id <> $1 and (heard.heard_at is null or turn.created_at > heard.heard_at)
        and ${mayHear('$1')} and ($2::bigint is null or (${AT}, turn.id) < ($2::bigint, $3::uuid))
      order by ${AT} desc, turn.id desc limit $4`,
    [viewer, from?.at ?? null, from?.id ?? null, limit + 1],
  )
  const { shown, next } = pageFrom(rows, limit)
  return { items: shown, next }
}

/** False when they may no longer hear it. */
export function markHeard(db: DatabasePort, listener: PersonId, threadId: ThreadId): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await stillMay(tx, listener, 'hear', { kind: 'thread', id: threadId }))) return false
    await tx.query(
      `insert into heard (thread_id, person_id) values ($1, $2)
       on conflict (thread_id, person_id) do update set heard_at = now()`,
      [threadId, listener],
    )
    return true
  })
}
