import type { CircleId, PersonId, ReadingId, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { filesOfReadings, forgetMadeOf, forgetTranslationsOf } from '../../jobs'
import { forgetApprovedShowsOf } from '../theatre'
import type { Trash } from '../trash'

type Bin = Pick<Trash, 'add'>

/** Their files are listed first, while the rows that name them are still there. True when there were any. */
async function forget(tx: DatabasePort, trash: Bin, which: string, params: unknown[]): Promise<boolean> {
  const readings = await tx.query<{ id: ReadingId }>(
    `select id from reading where ${which} order by id for update`,
    params,
  )
  const ids = readings.map(({ id }) => id)
  await trash.add(tx, await filesOfReadings(tx, ids))
  await tx.query('delete from reading where id = any($1::uuid[])', [ids])
  return ids.length > 0
}

export const forgetReading = (tx: DatabasePort, trash: Bin, readingId: ReadingId) =>
  forget(tx, trash, 'id = $1', [readingId])

export const forgetReadingsIn = (tx: DatabasePort, trash: Bin, circleId: CircleId) =>
  forget(tx, trash, 'circle_id = $1', [circleId])

/** Everywhere, or in one circle. */
export const forgetReadingsInVoice = (tx: DatabasePort, trash: Bin, person: PersonId, circleId?: CircleId) =>
  forget(tx, trash, 'voice_of = $1 and circle_id = coalesce($2, circle_id)', [person, circleId ?? null])

/** Before these stories go. */
export const forgetReadingsOfTurns = (tx: DatabasePort, trash: Bin, turnIds: TurnId[]) =>
  forget(tx, trash, 'turn_id = any($1::uuid[])', [turnIds])

/** What AI made of what somebody said and wrote. For when they no longer allow it. Their recordings and letters stay. */
export async function forgetWhatAiMadeOf(tx: DatabasePort, trash: Bin, person: PersonId): Promise<void> {
  await forgetTranslationsOf(tx, person)
  await forgetMadeOf(tx, trash, person)
  await forgetApprovedShowsOf(tx, person)
  await forget(tx, trash, 'turn_id in (select id from turn where author_id = $1)', [person])
}

/** For an account that closes. What it asked for stays with the circle, without a name. */
export async function forgetWhoAsked(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('update reading set asked_by = null where asked_by = $1', [person])
}
