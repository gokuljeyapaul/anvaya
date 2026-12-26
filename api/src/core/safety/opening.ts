import type { MediaId, TurnId } from '@anvaya/shared'
import { noteWhenItOpens } from '../../access/opened'
import { OWN_CITY, wasOpened } from '../../access/safe'
import { startAnew, tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { isName } from './closing'
import type { Which } from './things'
import { readersOf } from './watched'

export interface OpeningNeeds {
  now: () => Date
  /** Part of the same transaction: what is made of a story, and who is told, waits until others may see it. */
  beginJobs: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  noteLeft: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  noteInvited: (tx: DatabasePort, invitationId: string) => Promise<void>
  dropMedia: (tx: DatabasePort, mediaId: MediaId) => Promise<unknown>
}

/**
 * What happens once something was found fine. If nobody else has seen it yet, it arrives now and not when it was
 * written, so nobody misses it. What was open before and only changed stays where it is.
 */
export function createOpening({ now, beginJobs, noteLeft, noteInvited, dropMedia }: OpeningNeeds) {
  const arrives = (since: string) => `${since} >= (select closed_since from safety_check where id = $2)`
  const inCircles = (table: string) => async (tx: DatabasePort, id: string, checkId: string) => {
    // What waits goes on waiting. The check and the wait end in any order, and neither opens anything for the other.
    await tx.query(
      `update ${table}_circle set shared_at = greatest(shared_at, now()) where ${table}_id = $1 and ${arrives('shared_at')}`,
      [id, checkId],
    )
  }
  const open: Record<Which['kind'], (tx: DatabasePort, id: string, checkId: string) => Promise<void>> = {
    post: inCircles('post'),
    memory: inCircles('memory'),
    async letter(tx, id, checkId) {
      // Only the first time, so one that has come is never on its way again.
      await tx.query('select 1 from letter_delivery where letter_id = $1 order by id for update', [id])
      await tx.query(
        `update letter_delivery set lands_at = $2::timestamptz, lands_on = greatest(lands_on,
                ($2::timestamptz at time zone coalesce((select time_zone from person where id = person_id), 'UTC'))::date)
          where letter_id = $1 and told_at is null and lands_at < $2::timestamptz
            and exists (select 1 from safety_check where id = $3 and opened_at >= now())`,
        [id, now().toISOString(), checkId],
      )
    },
    async turn(tx, id, checkId) {
      const arrived = await tx.query<{ id: TurnId }>(
        // What waits goes on waiting. When that is over already, whoever was asked hears of it now.
        `update turn set created_at = now(), opens_at = case when opens_at > now() then opens_at end where id = $1 and ${arrives('created_at')} returning id`,
        [id, checkId],
      )
      await tx.query(
        `update thread set created_at = now() from turn
          where turn.id = any($1::uuid[]) and turn.kind = 'question' and thread.id = turn.thread_id`,
        [arrived.map((turn) => turn.id)],
      )
      for (const turn of arrived) {
        await beginJobs(tx, turn.id)
        await noteLeft(tx, turn.id)
      }
    },
    async person(tx, id) {
      const [replaced] = await tx.query<{ picture: MediaId | null }>(
        `with before as (select id, picture_id from person where id = $1 and wanted_picture_id is not null)
         update person set name = coalesce(wanted_name, name), picture_id = coalesce(wanted_picture_id, picture_id),
                city_name = coalesce(wanted_city->>'name', city_name),
                city_country = coalesce(wanted_city->>'country', city_country),
                wanted_name = null, wanted_picture_id = null, wanted_city = null
          where id = $1 returning (select picture_id from before) as picture`,
        [id],
      )
      if (replaced?.picture) await dropMedia(tx, replaced.picture)
      await tellNew(tx, await readersOf(tx, { kind: 'person', id }))
    },
    async circle(tx, id) {
      await tx.query('update circle set name = coalesce(wanted_name, name), wanted_name = null where id = $1', [id])
      await tellNew(tx, await readersOf(tx, { kind: 'circle', id }))
    },
    async thread(tx, id, checkId) {
      await tx.query(
        `update thread set title = wanted_title, titled_at = wanted_at, wanted_title = null, wanted_at = null,
                titled_by = (select author_id from safety_check where id = $2)
          where id = $1 and wanted_title is not null`,
        [id, checkId],
      )
      await tellNew(tx, await readersOf(tx, { kind: 'thread', id }))
    },
    async tag(tx, id) {
      await tx.query('update tag set words = wanted_words where id = $1', [id])
      await tellNew(tx, await readersOf(tx, { kind: 'tag', id }))
    },
    async invitation(tx, id, checkId) {
      const arrived = await tx.query(
        `select 1 from invitation where id = $1 and email is not null and ${arrives('created_at')}`,
        [id, checkId],
      )
      if (arrived.length > 0) await noteInvited(tx, id)
    },
  }
  /** After the change to its check, in the same transaction. */
  return async (tx: DatabasePort, { kind, id }: Which, checkId: string): Promise<void> => {
    await noteWhenItOpens(tx, { kind, id })
    await open[kind](tx, id, checkId)
  }
}

export type Opening = ReturnType<typeof createOpening>

/** Others read a name, a city and a picture where they stand, so closing them takes all of it away from there. */
export async function closeName(tx: DatabasePort, { kind, id }: Which): Promise<void> {
  if (!isName({ kind, id })) return
  await startAnew(tx, await readersOf(tx, { kind, id }))
  if (kind === 'circle') {
    await tx.query(`update circle set wanted_name = coalesce(wanted_name, name), name = '?' where id = $1`, [id])
  }
  if (kind === 'tag') await tx.query('update tag set words = null where id = $1', [id])
  if (kind === 'thread') {
    await tx.query(
      `update thread set wanted_title = coalesce(wanted_title, title), wanted_at = coalesce(wanted_at, titled_at),
              title = null, titled_by = null
        where id = $1 and title is not null`,
      [id],
    )
  }
  if (kind !== 'person') return
  await tx.query(
    `update person set wanted_name = coalesce(wanted_name, name), name = '?',
            wanted_picture_id = coalesce(wanted_picture_id, picture_id), picture_id = null,
            wanted_city = ${OWN_CITY}::jsonb, city_name = null, city_country = null
      where id = $1`,
    [id],
  )
}

/** Others have it already, so a shorter limit comes too late for it. */
export const wasOpen = async (tx: DatabasePort, { kind, id }: Which) =>
  (await tx.query(`select 1 where ${wasOpened({ kind, id: '$1' })}`, [id])).length > 0
