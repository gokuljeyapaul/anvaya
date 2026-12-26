import type { CircleId, Input, PersonId } from '@anvaya/shared'
import { AccountClosed } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

/** How many people a circle holds, how many of them can be core members, and how many circles one person can be in. */
export interface CircleLimits {
  people: number
  core: number
  each: number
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

/**
 * Comes before somebody starts or joins a circle, and before their invitation is claimed. Until the transaction ends,
 * nobody else counts theirs, so two at once can't both take the last one. Their account can't close either.
 */
export async function mayBeInOneMore(tx: DatabasePort, personId: PersonId, limits: CircleLimits): Promise<boolean> {
  const here = await tx.query('select 1 from person where id = $1 and name is not null for no key update', [personId])
  if (here.length === 0) throw new AccountClosed()
  const theirs = await tx.query('select 1 from circle_member where person_id = $1 and removed_at is null', [personId])
  return theirs.length < limits.each
}

/**
 * Someone who comes back is an ordinary member, whatever they were before. What was there until now isn't new to them.
 * Only whether they are who they were taken for stays as open as it was.
 */
export async function addMember(
  tx: DatabasePort,
  { circleId, personId, invitedBy }: { circleId: CircleId; personId: PersonId; invitedBy: PersonId | null },
): Promise<void> {
  await tx.query(
    `insert into circle_member (circle_id, person_id, role, invited_by) values ($1, $2, 'member', $3)
     on conflict (circle_id, person_id) do update
       set removed_at = null, role = 'member', pin = null, came_at = now(), invited_by = excluded.invited_by`,
    [circleId, personId, invitedBy],
  )
}

/** For somebody without an account. They can be asked, and take this place when they join. */
export async function makePlace(
  tx: DatabasePort,
  addedBy: PersonId,
  circleId: CircleId,
  { name, callName, language }: Omit<Input<'addMember'>, 'circleId'>,
): Promise<PersonId> {
  const [person] = await tx.query<{ id: PersonId }>(
    "insert into person (name, wanted_name, language) values ('?', $1, $2) returning id",
    [name, language],
  )
  if (!person) throw new Error('An insert returned no id')
  await addMember(tx, { circleId, personId: person.id, invitedBy: null })
  await saveCallName(tx, { circleId, callerId: addedBy, personId: person.id, name: callName })
  return person.id
}

/**
 * For someone who joins as a person who is in the circle already. From now on everybody is asked whether it is really
 * them. For what is private between them, whoever invited them counts as having said yes. A yes from before was about
 * another place that the same account had, so it says nothing about this one. A "Not them" stays, and keeps it closed.
 */
export async function takePlace(
  tx: DatabasePort,
  { circleId, personId, invitedBy }: { circleId: CircleId; personId: PersonId; invitedBy: PersonId },
): Promise<void> {
  await tx.query(
    'update circle_member set was_here_before = true, came_at = now(), invited_by = $3 where circle_id = $1 and person_id = $2',
    [circleId, personId, invitedBy],
  )
  await tx.query('delete from member_confirmation where circle_id = $1 and person_id = $2 and is_them', [
    circleId,
    personId,
  ])
  // They may have left since, and be the one who comes back with it.
  if (invitedBy === personId) return
  await tx.query(
    `insert into member_confirmation (circle_id, person_id, said_by, is_them, said_themselves)
     values ($1, $2, $3, true, false) on conflict (circle_id, person_id, said_by) do nothing`,
    [circleId, personId, invitedBy],
  )
}

/** Said by themselves, whether or not they invited them. */
export async function saveConfirmation(
  tx: DatabasePort,
  { circleId, personId, saidBy, isThem }: { circleId: CircleId; personId: PersonId; saidBy: PersonId; isThem: boolean },
): Promise<void> {
  await tx.query(
    `insert into member_confirmation (circle_id, person_id, said_by, is_them, said_themselves) values ($1, $2, $3, $4, true)
     on conflict (circle_id, person_id, said_by) do update set is_them = excluded.is_them, said_themselves = true`,
    [circleId, personId, saidBy, isThem],
  )
}

/** Null takes the name away. */
export async function saveCallName(
  tx: DatabasePort,
  {
    circleId,
    callerId,
    personId,
    name,
  }: { circleId: CircleId; callerId: PersonId; personId: PersonId; name: string | null },
): Promise<void> {
  if (name === null) {
    await tx.query('delete from call_name where circle_id = $1 and caller_id = $2 and person_id = $3', [
      circleId,
      callerId,
      personId,
    ])
    return
  }
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, callerId, personId, name],
  )
}
