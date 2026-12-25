import type { PersonId } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { MB } from './rules'
import type { MediaLimits } from './rules'
import { UNUSED } from './uses'

export type ShareIsUp = 'too_many_files' | 'storage_full'
/** Whose file it will be. Without an account, it counts for whoever made the private link they came by. */
export interface Sender {
  owner: PersonId
  linkMaker?: PersonId
}
interface Sending extends Sender {
  bytes: number
  now: Date
}

/** A new day begins at midnight in India. */
const dayOf = (time: string) => `(${time}::timestamptz at time zone 'Asia/Kolkata')::date`

/**
 * Each person's own part of the storage. All who answer through the private links of one person have one together. What
 * they only started to send counts too, and for the day also what they deleted since. Owns: upload_day.
 */
export async function takeShare(tx: DatabasePort, limits: MediaLimits, sending: Sending): Promise<ShareIsUp | null> {
  const { owner, linkMaker, bytes, now } = sending
  await mustStillBeHere(tx, owner)
  const isUp = await whatIsUp(tx, limits, sending)
  if (isUp && !(linkMaker && (await stillOwesAnAnswer(tx, owner)))) return isUp
  await tx.query(
    `update upload_day set files = files + 1, bytes = bytes + $4
      where person_id = $1 and by_links = $2 and day = ${dayOf('$3')}`,
    [linkMaker ?? owner, linkMaker !== undefined, now.toISOString(), bytes],
  )
  return null
}

/** Changes nothing yet. Until the transaction ends it holds on to their day, so two files never both get the last place. */
async function whatIsUp(
  tx: DatabasePort,
  { dailyFiles, dailyMb, totalMb }: MediaLimits,
  { owner, linkMaker, bytes, now }: Sending,
): Promise<ShareIsUp | null> {
  const whose = linkMaker ?? owner
  const [today] = await tx.query<{ files: number; bytes: number }>(
    `with past as (delete from upload_day where person_id = $1 and day < ${dayOf('$3')})
     insert into upload_day (person_id, by_links, day) values ($1, $2, ${dayOf('$3')})
     on conflict (person_id, day, by_links) do update set files = upload_day.files
     returning files, bytes::float8 as bytes`,
    [whose, linkMaker !== undefined, now.toISOString()],
  )
  if (!today) throw new Error('A count returned nothing')
  if (today.files >= dailyFiles || today.bytes + bytes > dailyMb * MB) return 'too_many_files'
  return (await bytesKept(tx, { owner, linkMaker })) + bytes > totalMb * MB ? 'storage_full' : null
}

const OF_THEIR_LINKS = `owner_id in (
  select teller.id from thread join person teller on teller.id = thread.teller_id
   where thread.asked_by = $1 and teller.login_id is null)`

/** Files in a day that weren't sound, for each link, that still leave room for one that is. */
const MOST_MISTAKES = 3

/** Whatever others have sent, there is room for one recording for each open link, or somebody's story would be lost. */
async function stillOwesAnAnswer(tx: DatabasePort, teller: PersonId): Promise<boolean> {
  const more = await tx.query(
    `select 1
       from (select count(*) as open from link
              where person_id = $1 and used_at is null and cancelled_at is null and expires_at > now()) as links,
            (select count(*) filter (where status <> 'refused' and deleted_at is null and ${UNUSED}) as sent,
                    count(*) filter (where status = 'refused' and created_at > now() - interval '1 day') as mistakes
               from media where owner_id = $1) as files
      where sent < open and mistakes < open * $2::int`,
    [teller, MOST_MISTAKES],
  )
  return more.length > 0
}

const bytesKept = async (tx: DatabasePort, { owner, linkMaker }: Sender): Promise<number> => {
  const [all] = await tx.query<{ bytes: number }>(
    `select coalesce(sum(bytes), 0)::float8 as bytes from media
      where ${linkMaker ? OF_THEIR_LINKS : 'owner_id = $1'} and deleted_at is null and status <> 'refused'`,
    [linkMaker ?? owner],
  )
  return all?.bytes ?? 0
}

/** Each open link has room beyond the total, so there are no new ones once it is reached. */
export async function mayMakeLink(tx: DatabasePort, { totalMb }: MediaLimits, maker: PersonId): Promise<boolean> {
  return (await bytesKept(tx, { owner: maker, linkMaker: maker })) < totalMb * MB
}

/** It was told to the helper, so it takes no place among their files of today. */
export async function countAsClip(
  tx: DatabasePort,
  { dailyClips }: MediaLimits,
  { owner, now }: Pick<Sending, 'owner' | 'now'>,
): Promise<void> {
  await tx.query(
    `update upload_day set files = files - 1, clips = clips + 1
      where person_id = $1 and day = ${dayOf('$2')} and not by_links and files > 0 and clips < $3`,
    [owner, now.toISOString(), dailyClips],
  )
}

/** For whoever sends nothing any more. */
export async function forgetPastDays(db: DatabasePort, now: Date): Promise<void> {
  await db.query(`delete from upload_day where day < ${dayOf('$1')}`, [now.toISOString()])
}

export async function forgetShareOf(tx: DatabasePort, owner: PersonId): Promise<void> {
  await tx.query('delete from upload_day where person_id = $1', [owner])
}
