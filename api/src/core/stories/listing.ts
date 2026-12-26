import type { Input, Output, PersonId, ThreadCard, TurnId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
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

/** Something of this kind that the person looking may hear. One they may not isn't hinted at. */
const heard = (which: string, what = 'turn.text') =>
  `select ${what} from turn where turn.thread_id = thread.id and ${which} and ${mayHear('$2')}`

/** The questions of a circle, the last one asked first. Null when `before` is no place in the list. */
export async function readThreads(
  db: DatabasePort,
  viewer: PersonId,
  { circleId, waiting, before, limit }: Input<'seeThreads'>,
  readAloudOf: ReadAloudOf,
): Promise<Output<'seeThreads'> | null> {
  const from = placeIn(before)
  if (from === undefined) return null
  const rows = await db.query<
    Found<Omit<ThreadCard, 'readAloud' | 'title'>> & Place & { questionId: TurnId | null; title: string | null }
  >(
    `with card as (
       select thread.id, thread.circle_id as "circleId", ${named('asker')} as "askedBy", ${named('teller')} as teller,
              ${isoTime('thread.created_at')} as "askedAt", (${heard(`turn.kind = 'question'`)} limit 1) as question,
              (${heard(`turn.kind = 'question'`, 'turn.id')} limit 1) as "questionId",
              (${heard(`turn.kind = 'question'`, forChild('turn', '$2'))} limit 1) as "forChild",
              (${heard(`turn.kind = 'question'`, opensAt('$2'))} limit 1) as "opensAt",
              ${titleFor('$2')} as title, not exists (${heard(`turn.kind = 'story'`)}) as waiting, ${AT} as place,
              (select ${checkFor({ kind: 'turn', id: 'turn.id' }, '$2')} from turn
                where turn.thread_id = thread.id and turn.kind = 'question' order by turn.created_at limit 1) as check
         from thread
         join person asker on asker.id = thread.asked_by
         join person teller on teller.id = thread.teller_id
        where thread.circle_id = $1 and exists (${heard('true')})
          and ($3::bigint is null or (${AT}, thread.id) < ($3::bigint, $4::uuid)))
     select *, place::text as at from card where waiting or not $5::boolean order by place desc, id desc limit $6`,
    [circleId, viewer, from?.at ?? null, from?.id ?? null, waiting, limit + 1],
  )
  const { shown, next } = pageFrom(rows, limit)
  const items: ThreadCard[] = []
  for (const { questionId, title, ...card } of shown) {
    const isForThem = questionId !== null && card.teller.personId === viewer
    const readAloud = isForThem ? await readAloudOf(db, questionId, viewer) : null
    items.push({ ...leaveOutNulls(card), ...(title !== null && { title }), readAloud })
  }
  return { items, next }
}
