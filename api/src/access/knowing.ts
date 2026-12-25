import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/**
 * Whether what is private between two people in a circle is open to one of them, as SQL. The one definition: everything
 * between two people asks it. Someone who joined as a person who was here before may be anybody who got hold of the
 * link. So it stays closed to them until the other says "Yes, that's them". It is never closed to the other.
 */
export function isOpenBetween({ circle, viewer, other }: Between): string {
  return isKnown({ circle, viewer, other, ifSaid: 'said.is_them' })
}

/**
 * Whether someone may know of a copied voice, as SQL. The one definition. When its owner took a place that was already
 * there, it could be anybody's voice under that name. So it is closed until this listener has said "Yes, that's them"
 * themselves, which inviting them is not. Whoever blocked somebody doesn't hear their voice either.
 */
export function isVoiceOpenTo({
  circle,
  owner,
  listener,
}: {
  circle: string
  owner: string
  listener: string
}): string {
  const isKnownTo = isKnown({ circle, viewer: owner, other: listener, ifSaid: 'said.is_them and said.said_themselves' })
  return `(${isKnownTo} and not exists (select 1 from block where by_id = ${listener} and block.person_id = ${owner}))`
}

interface Between {
  circle: string
  viewer: string
  other: string
}

function isKnown({ circle, viewer, other, ifSaid }: Between & { ifSaid: string }): string {
  return `(${viewer} = ${other} or not exists (
    select 1 from circle_member place
     where place.circle_id = ${circle} and place.person_id = ${viewer} and place.was_here_before
       and not exists (
         select 1 from member_confirmation said
          where said.circle_id = place.circle_id and said.person_id = place.person_id
            and said.said_by = ${other} and ${ifSaid})))`
}

/** Nothing private is written to somebody of whom the writer has said "Not them". */
export async function saidNotThem(
  db: DatabasePort,
  { circleId, writer, reader }: { circleId: CircleId; writer: PersonId; reader: PersonId },
): Promise<boolean> {
  const rows = await db.query(
    'select 1 from member_confirmation where circle_id = $1 and person_id = $2 and said_by = $3 and not is_them',
    [circleId, reader, writer],
  )
  return rows.length > 0
}
