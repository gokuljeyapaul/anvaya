import type { NewsItem, PersonId, ThreadId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import type { DatabasePort } from '../../integrations/ports'

const MOST_NEWS = 50

/** What others have said that this person may hear and hasn't yet, newest first. */
export function newsFor(db: DatabasePort, viewer: PersonId): Promise<NewsItem[]> {
  return db.query<NewsItem>(
    `select turn.kind, circle.id as "circleId", circle.name as "circleName", thread.id as "threadId",
            turn.id as "turnId", coalesce(called.name, author.name) as "from",
            to_char(turn.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from turn
       join thread on thread.id = turn.thread_id
       join circle on circle.id = thread.circle_id
       join person author on author.id = turn.author_id
       left join call_name called
         on called.circle_id = circle.id and called.caller_id = $1 and called.person_id = author.id
       left join heard on heard.thread_id = thread.id and heard.person_id = $1
      where turn.author_id <> $1 and (heard.heard_at is null or turn.created_at > heard.heard_at)
        and ${mayHear('$1')}
      order by turn.created_at desc, turn.id limit ${String(MOST_NEWS)}`,
    [viewer],
  )
}

export async function markHeard(db: DatabasePort, listener: PersonId, threadId: ThreadId): Promise<void> {
  await db.query(
    `insert into heard (thread_id, person_id) values ($1, $2)
     on conflict (thread_id, person_id) do update set heard_at = now()`,
    [threadId, listener],
  )
}
