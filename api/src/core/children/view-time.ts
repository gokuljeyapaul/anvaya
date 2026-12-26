import type { ChildId, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { isoTime } from '../time'

/** By the database's clock. An address and a page can be changed by whoever holds the phone, and its clock as well. */
export const VIEW_IS_OVER = '(child_view.ended_at is not null or coalesce(child_view.ends_at <= now(), false))'
/** Rounded up, so it is 0 only once it is over. */
export const SECONDS_LEFT = `case when ${VIEW_IS_OVER} then 0
  else ceil(extract(epoch from child_view.ends_at - now()))::int end`
/** From what they chose to how long that is, as a parameter that is text. Null for none. */
export const lengthOf = (chosen: string) =>
  `case ${chosen} when '10_minutes' then interval '10 minutes' when '20_minutes' then interval '20 minutes'
   when '30_minutes' then interval '30 minutes' end`

/** For a parent, about their own phones. That the other one has any is never said. */
export function createChildPhones(db: DatabasePort) {
  return {
    /** Null when they don't look after this child any more. */
    async see(guardianId: PersonId, childId: ChildId): Promise<Output<'seeChildPhones'> | null> {
      const [theirs] = await db.query<Output<'seeChildPhones'>>(
        `select time_limit as "lastTimeLimit",
                coalesce((select json_agg(json_build_object('until', ${isoTime('ends_at')}) order by ends_at nulls last)
                            from child_view where child_view.child_id = $2 and child_view.guardian_id = $1
                             and not ${VIEW_IS_OVER}), '[]') as "openOn"
           from guardian where person_id = $1 and child_id = $2 and agreed_at is not null`,
        [guardianId, childId],
      )
      return theirs ?? null
    },

    /** Those whose time is over too, because a last story may still play there. */
    async end(guardianId: PersonId, childId: ChildId): Promise<void> {
      await db.query(
        `update child_view set ended_at = now() where guardian_id = $1 and child_id = $2 and ended_at is null`,
        [guardianId, childId],
      )
    },
  }
}

/** Their sessions end, all or all but one, so no phone of theirs is in a child's view any more. */
export async function endViewsOf(tx: DatabasePort, loginId: string, butHash: string | null): Promise<void> {
  await tx.query(
    `update child_view set ended_at = now() from person
      where person.id = guardian_id and login_id = $1 and session_hash is distinct from $2 and ended_at is null`,
    [loginId, butHash],
  )
}
