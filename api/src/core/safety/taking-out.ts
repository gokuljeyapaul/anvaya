import type { CircleId, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { isOpenIn, isPostOpenIn } from '../../access/seeing-posts'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { holdThing } from './things'
import type { Which } from './things'

type Out = 'post' | 'memory' | 'turn'

/** Where each kind is in a circle, and others could see it there. */
const IS_THERE: Record<Out, string> = {
  post: `exists (select 1 from post_circle at where post_id = $1 and circle_id = $2 and ${isPostOpenIn('at')})`,
  memory: `exists (select 1 from memory_circle at where memory_id = $1 and circle_id = $2 and ${isOpenIn('at')})`,
  turn: `exists (select 1 from turn join thread on thread.id = turn.thread_id
    where turn.id = $1 and thread.circle_id = $2 and turn.kind = 'story' and turn.speaker_confirmed_by is not null)`,
}

/** For a core member. Whoever made it keeps it, and can't share it there again. */
export function createTakingOut(db: DatabasePort) {
  /** One that is held is `not_found`, because nobody may learn of it. */
  return (actor: PersonId, circleId: CircleId, which: Which & { kind: Out }): Promise<'removed' | 'not_found'> =>
    db.transaction(async (tx) => {
      await tx.query('select 1 from circle where id = $1 for no key update', [circleId])
      if (!(await isStillCore(tx, actor, circleId))) return 'not_found'
      await holdThing(tx, which)
      return whileWatched(tx, [which], () => takeOut(tx, { actor, circleId, which }))
    })
}

async function takeOut(
  tx: DatabasePort,
  { actor, circleId, which }: { actor: PersonId; circleId: CircleId; which: Which & { kind: Out } },
): Promise<'removed' | 'not_found'> {
  const taken = await tx.query(
    `insert into taken_out (check_id, circle_id)
         select id, $2 from safety_check
          where ${which.kind}_id = $1 and (status = 'fine' or (status in ('reported', 'for_admin', 'disputed')
              and exists (select 1 from report where report.check_id = safety_check.id and report.by_id = $3))) and ${IS_THERE[which.kind]}
         on conflict do nothing returning 1`,
    [which.id, circleId, actor],
  )
  if (taken.length === 0) return 'not_found'
  if (which.kind !== 'turn') {
    await tx.query(`delete from ${which.kind}_circle where ${which.kind}_id = $1 and circle_id = $2`, [
      which.id,
      circleId,
    ])
  }
  return 'removed'
}

/** From any of these. The thing must be held. */
export async function isTakenOut(tx: DatabasePort, { kind, id }: Which, circleIds: CircleId[]): Promise<boolean> {
  const out = await tx.query(
    `select 1 from taken_out join safety_check looked on looked.id = taken_out.check_id
      where looked.${kind}_id = $1 and taken_out.circle_id = any($2::uuid[])`,
    [id, circleIds],
  )
  return out.length > 0
}
