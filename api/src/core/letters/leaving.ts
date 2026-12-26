import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { hasLanded, isOnItsWay, waitsForItsSender } from '../../access/seeing-letters'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { forgetFiles } from '../media'
import type { Trash } from '../trash'

type Bin = Pick<Trash, 'add'>

/** Someone leaves a circle. What was on its way to them or from them never lands. The circle is locked already. */
export async function stopLetters(
  tx: DatabasePort,
  { circleId, personId, now }: { circleId: CircleId; personId: PersonId; now: Date },
): Promise<void> {
  await stop(tx, 'letter.circle_id = $2 and $3 in (letter_delivery.person_id, letter.from_id)', now, [
    circleId,
    personId,
  ])
}

/**
 * A child is no longer allowed in this circle. What was on its way for them never lands, and its sender keeps it. Whoever
 * has one already keeps that, and no longer reads whom it was for. Gives back who they are.
 */
export async function stopLettersFor(
  tx: DatabasePort,
  { childIds, circleId, now }: { childIds: ChildId[]; circleId: CircleId; now: Date },
): Promise<PersonId[]> {
  const letters = await tx.query<{ id: string }>(
    `select id from letter where circle_id = $1 and child_id = any($2::uuid[]) and not is_nameless order by id for update`,
    [circleId, childIds],
  )
  const ids = letters.map(({ id }) => id)
  if (ids.length === 0) return []
  await stop(tx, 'letter.id = any($2::uuid[])', now, [ids])
  await stopWaiting(tx, 'letter.id = any($1::uuid[])', ids, now)
  await tx.query('update letter set is_nameless = true where id = any($1::uuid[])', [ids])
  const readers = await tx.query<{ id: PersonId }>(
    'select distinct person_id as id from letter_delivery where letter_id = any($1::uuid[]) and stopped_at is null',
    [ids],
  )
  return readers.map(({ id }) => id)
}

/**
 * The circle must be locked `for update` by now. Letters to everyone go with it. Those on their way are stopped, and so
 * are those that still waited for their sender: without a circle nobody could say yes any more. What has landed with one
 * person stays with both. Gives back who had one, because nothing may need them any more.
 */
export async function forgetLettersIn(
  tx: DatabasePort,
  trash: Bin,
  circleId: CircleId,
  now: Date,
): Promise<PersonId[]> {
  const all = await tx.query<{ id: string; toEveryone: boolean }>(
    'select id, to_everyone as "toEveryone" from letter where circle_id = $1 order by id for update',
    [circleId],
  )
  const idsOf = (toEveryone: boolean) => all.filter((one) => one.toEveryone === toEveryone).map(({ id }) => id)
  const readers = await deleteLetters(tx, trash, idsOf(true))
  await stop(tx, 'letter.circle_id = $2', now, [circleId])
  await stopWaiting(tx, 'letter.circle_id = $1', circleId, now)
  return [...readers, ...(await deleteNobodys(tx, trash, idsOf(false)))]
}

/**
 * For an account that closes. Their own letters go, also for whoever has one. Those to them stay with their senders,
 * and this side of them is gone. Gives back their readers.
 */
export async function forgetLettersOf(tx: DatabasePort, trash: Bin, person: PersonId, now: Date): Promise<PersonId[]> {
  const theirs = await tx.query<{ id: string; isSender: boolean }>(
    `select id, from_id = $1 as "isSender" from letter
      where from_id = $1 or id in (select letter_id from letter_delivery where person_id = $1) order by id for update`,
    [person],
  )
  const written = theirs.filter(({ isSender }) => isSender).map(({ id }) => id)
  const received = theirs.filter(({ isSender }) => !isSender).map(({ id }) => id)

  const readers = await deleteLetters(tx, trash, written)
  await stop(tx, 'letter_delivery.person_id = $2', now, [person])
  await stopWaiting(tx, 'letter_delivery.person_id = $1', person, now)
  await tx.query(
    `update letter_delivery set removed_at = $2
      where person_id = $1 and removed_at is null and ${hasLanded('letter_delivery', '$2')}`,
    [person, now.toISOString()],
  )
  return [...readers, ...(await deleteNobodys(tx, trash, received))]
}

/** Someone who was here without a login turned out to have an account. That one may have had the same letter before. */
export async function handOverLetters(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query(
    `delete from letter_delivery where person_id = $2
        and letter_id in (select letter_id from letter_delivery where person_id = $1)`,
    [from, to],
  )
  await tx.query('update letter_delivery set person_id = $2 where person_id = $1', [from, to])
}

/** As SQL over `letter`: its sender removed it, and nobody it is for has it or will get it. */
export const NOBODYS = `letter.removed_at is not null and not exists (
  select 1 from letter_delivery
   where letter_id = letter.id and letter_delivery.removed_at is null and stopped_at is null)`

/** Locked in the same order everywhere, and only then changed, so two changes at once can't wait for each other. */
async function stop(tx: DatabasePort, which: string, now: Date, params: (string | string[])[]): Promise<void> {
  const coming = `select letter_delivery.id, letter.id as "letterId" from letter_delivery join letter on letter.id = letter_id
    where ${isOnItsWay('letter_delivery', '$1')} and ${which}`
  const locked = await tx.query<{ id: string; letterId: string }>(
    `${coming} order by letter_delivery.id for update of letter_delivery`,
    [now.toISOString(), ...params],
  )
  // An envelope may have said that it is coming.
  await whileWatched(
    tx,
    locked.map(({ letterId }) => ({ kind: 'letter', id: letterId, now })),
    () =>
      tx.query(
        `update letter_delivery set stopped_at = $1 where id = any($2::uuid[]) and ${isOnItsWay('letter_delivery', '$1')}`,
        [now.toISOString(), locked.map(({ id }) => id)],
      ),
  )
}

/**
 * What still waits for its sender will never be opened, whether or not a worker has seen it land. Its reader can't have
 * read it, unless the sender changed their mind. Then what they had removed stays removed.
 */
async function stopWaiting(tx: DatabasePort, which: string, value: string | string[], now: Date): Promise<void> {
  const waiting = await tx.query<{ id: string }>(
    `select letter_delivery.id from letter_delivery join letter on letter.id = letter_id
      where ${which} and stopped_at is null and letter_delivery.removed_at is null
        and ${waitsForItsSender('letter_delivery')}
      order by letter_delivery.id for update of letter_delivery`,
    [value],
  )
  await tx.query('update letter_delivery set stopped_at = $1, told_at = null where id = any($2::uuid[])', [
    now.toISOString(),
    waiting.map((one) => one.id),
  ])
}

/** Of these, those that nobody has or will get. Gives back whom they were for. */
async function deleteNobodys(tx: DatabasePort, trash: Bin, letterIds: string[]): Promise<PersonId[]> {
  const nobodys = await tx.query<{ id: string }>(`select id from letter where id = any($1::uuid[]) and ${NOBODYS}`, [
    letterIds,
  ])
  return deleteLetters(
    tx,
    trash,
    nobodys.map(({ id }) => id),
  )
}

async function deleteLetters(tx: DatabasePort, trash: Bin, letterIds: string[]): Promise<PersonId[]> {
  if (letterIds.length === 0) return []
  const files = await tx.query<{ id: string }>(
    'select media_id as id from letter_media where letter_id = any($1::uuid[])',
    [letterIds],
  )
  const readers = await tx.query<{ id: PersonId }>(
    'select distinct person_id as id from letter_delivery where letter_id = any($1::uuid[])',
    [letterIds],
  )
  await tx.query('delete from letter where id = any($1::uuid[])', [letterIds])
  await forgetFiles(
    tx,
    trash,
    files.map(({ id }) => id),
  )
  return readers.map(({ id }) => id)
}
