import type { AdminRecord, Input, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'
import { isKeptFrom } from './case'
import type { Case } from './case'

const AT = microseconds('at')

/** Part of what it is about, so nothing is ever done without a line. */
export async function writeDown(
  tx: DatabasePort,
  by: PersonId,
  did: AdminRecord['did'],
  about: Pick<Case, 'id' | 'inTheirCircle'> | null = null,
  because: AdminRecord['because'] = null,
): Promise<void> {
  await tx.query(
    'insert into admin_record (by_id, did, case_id, in_their_circle, because) values ($1, $2, $3, $4, $5)',
    [by, did, about?.id ?? null, about?.inTheirCircle ?? false, because],
  )
}

/** The last one first, but for what would tell them that something of theirs was reported. Null when `before` is no place in the list. */
export async function readRecords(
  db: DatabasePort,
  admin: PersonId,
  { before, limit }: Input<'seeRecords'>,
): Promise<Output<'seeRecords'> | null> {
  const from = placeIn(before)
  if (from === undefined) return null
  const rows = await db.query<AdminRecord & Omit<Place, 'at'> & { place: string }>(
    `select id, ${isoTime('at')} as at, by_id as by, did, case_id as "caseId", because, in_their_circle as "inTheirCircle",
            ${AT}::text as place
       from admin_record where ($1::bigint is null or (${AT}, id) < ($1::bigint, $2::uuid))
        and not exists (select 1 from admin_case where admin_case.id = case_id and ${isKeptFrom('$4')})
      order by ${AT} desc, id desc limit $3`,
    [from?.at ?? null, from?.id ?? null, limit + 1, admin],
  )
  const { shown, next } = pageFrom(
    rows.map(({ place, ...record }) => ({ record, id: record.id, at: place })),
    limit,
  )
  return { items: shown.map(({ record }) => record), next }
}
