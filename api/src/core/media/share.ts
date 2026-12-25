import type { PersonId } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { MB } from './rules'
import type { MediaLimits } from './rules'

export type ShareIsUp = 'too_many_files' | 'storage_full'
interface Sending {
  owner: PersonId
  bytes: number
  now: Date
}

/** A new day begins at midnight in India. */
const dayOf = (time: string) => `(${time}::timestamptz at time zone 'Asia/Kolkata')::date`

/**
 * Each person's own part of the storage. What they only started to send counts too, and for the day also what they
 * deleted since. Owns: upload_day.
 */
export async function takeShare(
  tx: DatabasePort,
  { dailyFiles, dailyMb, totalMb }: MediaLimits,
  { owner, bytes, now }: Sending,
): Promise<ShareIsUp | null> {
  await mustStillBeHere(tx, owner)
  // Changes nothing yet. Until the transaction ends it holds on to their day, so two files never both get the last place.
  const [today] = await tx.query<{ files: number; bytes: number }>(
    `with past as (delete from upload_day where person_id = $1 and day < ${dayOf('$2')})
     insert into upload_day (person_id, day) values ($1, ${dayOf('$2')})
     on conflict (person_id, day) do update set files = upload_day.files
     returning files, bytes::float8 as bytes`,
    [owner, now.toISOString()],
  )
  const [all] = await tx.query<{ bytes: number }>(
    `select coalesce(sum(bytes), 0)::float8 as bytes from media
      where owner_id = $1 and deleted_at is null and status <> 'refused'`,
    [owner],
  )
  if (!today || !all) throw new Error('A count returned nothing')
  if (today.files >= dailyFiles || today.bytes + bytes > dailyMb * MB) return 'too_many_files'
  if (all.bytes + bytes > totalMb * MB) return 'storage_full'
  await tx.query(
    `update upload_day set files = files + 1, bytes = bytes + $3 where person_id = $1 and day = ${dayOf('$2')}`,
    [owner, now.toISOString(), bytes],
  )
  return null
}

/** It was told to the helper, so it takes no place among their files of today. */
export async function countAsClip(
  tx: DatabasePort,
  { dailyClips }: MediaLimits,
  { owner, now }: Omit<Sending, 'bytes'>,
): Promise<void> {
  await tx.query(
    `update upload_day set files = files - 1, clips = clips + 1
      where person_id = $1 and day = ${dayOf('$2')} and files > 0 and clips < $3`,
    [owner, now.toISOString(), dailyClips],
  )
}

/** Someone who was here without a login turned out to have an account. What they sent today still counts. */
export async function handOverShare(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query(
    `insert into upload_day (person_id, day, files, clips, bytes)
     select $2, day, files, clips, bytes from upload_day where person_id = $1
     on conflict (person_id, day) do update
       set files = upload_day.files + excluded.files, clips = upload_day.clips + excluded.clips, bytes = upload_day.bytes + excluded.bytes`,
    [from, to],
  )
  await forgetShareOf(tx, from)
}

/** For whoever sends nothing any more. */
export async function forgetPastDays(db: DatabasePort, now: Date): Promise<void> {
  await db.query(`delete from upload_day where day < ${dayOf('$1')}`, [now.toISOString()])
}

export async function forgetShareOf(tx: DatabasePort, owner: PersonId): Promise<void> {
  await tx.query('delete from upload_day where person_id = $1', [owner])
}
