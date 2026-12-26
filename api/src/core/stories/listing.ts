import type { Input, Output, PersonId, ThreadCard, ThreadId, TurnId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { isInVain, isWithSomebodyElse } from '../../access/reaching'
import { checkFor } from '../../access/safe'
import { titleFor } from '../../access/title'
import type { DatabasePort } from '../../integrations/ports'
import { forChild, leaveOutNulls } from '../for-child'
import type { Found } from '../for-child'
import { named } from '../named'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'
import type { ReadAloudOf } from './describing'
import { opensAt } from './threads'

const AT = microseconds('thread.created_at')

/** Something in a thread that the person looking may hear, as SQL over `thread`. One they may not isn't hinted at. */
export const heard = (which: string, what = 'turn.text') =>
  `select ${what} from turn where turn.thread_id = thread.id and ${which} and ${mayHear('$1')}`

/** As SQL over `thread`. A side has no question, so it is none. */
const isQuestion = `exists (select 1 from turn where turn.thread_id = thread.id and turn.kind = 'question')`

/**
 * Whether a question still waits for whoever was asked, as SQL over `thread`: as far as the person looking may know,
 * nobody has told a story, whoever was asked can answer, and it isn't with somebody else by now.
 */
export const isWaiting = `(${isQuestion} and exists (${heard(`turn.kind = 'question'`)})
  and not exists (${heard(`turn.kind = 'story'`)}) and not ${isInVain} and not ${isWithSomebodyElse('$1')})`

type Row = Found<Omit<ThreadCard, 'readAloud' | 'title'>> & { title: string | null }

const cardOf = <One extends Row>({ title, ...row }: One) => ({
  ...leaveOutNulls(row),
  ...(title !== null && { title }),
})

/** As SQL over `thread`, `asker` and `teller`. */
const CARD = `thread.id, thread.circle_id as "circleId", ${named('asker')} as "askedBy", ${named('teller')} as teller,
  ${isoTime('thread.created_at')} as "askedAt", (${heard(`turn.kind = 'question'`)} limit 1) as question,
  (${heard(`turn.kind = 'question'`, forChild('turn', '$1'))} limit 1) as "forChild",
  (${heard(`turn.kind = 'question'`, opensAt('$1'))} limit 1) as "opensAt",
  ${titleFor('$1')} as title, ${isWaiting} as waiting,
  (select ${checkFor({ kind: 'turn', id: 'turn.id' }, '$1')} from turn
    where turn.thread_id = thread.id and turn.kind = 'question' order by turn.created_at limit 1) as check`
const FROM = `from thread
  join person asker on asker.id = thread.asked_by
  join person teller on teller.id = thread.teller_id`

/** The questions of a circle, the last one asked first. Null when `before` is no place in the list. */
export async function readThreads(
  db: DatabasePort,
  viewer: PersonId,
  { circleId, waiting, before, limit }: Input<'seeThreads'>,
  readAloudOf: ReadAloudOf,
): Promise<Output<'seeThreads'> | null> {
  const from = placeIn(before)
  if (from === undefined) return null
  const rows = await db.query<Row & Place & { questionId: TurnId | null }>(
    `with card as (
       select ${CARD}, (${heard(`turn.kind = 'question'`, 'turn.id')} limit 1) as "questionId", ${AT} as place
         ${FROM}
        where thread.circle_id = $2 and exists (${heard('true')}) and ${isQuestion}
          and ($3::bigint is null or (${AT}, thread.id) < ($3::bigint, $4::uuid)))
     select *, place::text as at from card where waiting or not $5::boolean order by place desc, id desc limit $6`,
    [viewer, circleId, from?.at ?? null, from?.id ?? null, waiting, limit + 1],
  )
  const { shown, next } = pageFrom(rows, limit)
  const items: ThreadCard[] = []
  for (const { questionId, ...row } of shown) {
    const card = cardOf(row)
    const isForThem = questionId !== null && card.teller.personId === viewer
    const readAloud = isForThem ? await readAloudOf(db, questionId, viewer) : null
    items.push({ ...card, readAloud })
  }
  return { items, next }
}

/** Those of these in which they may hear anything, the oldest first. Only named, so nothing is read aloud. */
export async function readCards(db: DatabasePort, viewer: PersonId, threadIds: ThreadId[]): Promise<ThreadCard[]> {
  if (threadIds.length === 0) return []
  const rows = await db.query<Row>(
    `select ${CARD} ${FROM} where thread.id = any($2::uuid[]) and exists (${heard('true')})
      order by thread.created_at, thread.id`,
    [viewer, threadIds],
  )
  return rows.map((row) => ({ ...cardOf(row), readAloud: null }))
}
