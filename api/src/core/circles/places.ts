import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/** How many people a circle holds, and how many of them can be core members. */
export interface CircleLimits {
  people: number
  core: number
}

/**
 * Comes before any check of who is in a circle or who runs it. Two changes at once would otherwise both see
 * the last free place, or both see another core member who is about to go. Asking and reading are not held up.
 */
export async function lockCircle(tx: DatabasePort, circleId: CircleId): Promise<void> {
  await tx.query('select 1 from circle where id = $1 for no key update', [circleId])
}

export async function hasRoom(db: DatabasePort, circleId: CircleId, limits: CircleLimits): Promise<boolean> {
  const people = await db.query('select 1 from circle_member where circle_id = $1 and removed_at is null', [circleId])
  return people.length < limits.people
}

/** Someone who comes back is an ordinary member, whatever they were before. */
export async function addMember(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<void> {
  await tx.query(
    `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')
     on conflict (circle_id, person_id) do update set removed_at = null, role = 'member'`,
    [circleId, personId],
  )
}

export async function saveCallName(
  tx: DatabasePort,
  { circleId, callerId, personId, name }: { circleId: CircleId; callerId: PersonId; personId: PersonId; name: string },
): Promise<void> {
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, callerId, personId, name],
  )
}
