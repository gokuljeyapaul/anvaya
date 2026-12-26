import type { Envelope, Letter, LetterId, PersonId } from '@anvaya/shared'
import { hasLanded, isComing, maySeeLetter, waitsForItsSender } from '../../access/seeing-letters'
import { checkFor } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import { forChild, leaveOutNulls } from '../for-child'
import type { Found } from '../for-child'
import { MEDIA } from '../media'
import { named } from '../named'
import { isoTime } from '../time'

const NAMED = named('person')
const day = (column: string) => `to_char(${column}, 'YYYY-MM-DD')`

/** Letters as one person may see them, in no particular order. Any they may not open are left out. */
export async function readLetters(
  db: DatabasePort,
  viewer: PersonId,
  letterIds: string[],
  now: Date,
): Promise<Letter[]> {
  const letters = await db.query<Found<Omit<Letter, 'opensAt'>> & { opensAt: string | null }>(
    `select letter.id, letter.text, letter.text_from as "textFrom", ${isoTime('letter.sent_at')} as "sentAt",
            ${forChild('letter', '$1')} as "forChild",
            ${checkFor({ kind: 'letter', id: 'letter.id' }, '$1')} as check,
            case when letter.from_id = $1 and letter.opens_at > now() then ${isoTime('letter.opens_at')} end as "opensAt",
            (select ${NAMED} from person where person.id = letter.from_id) as "from",
            case when not letter.to_everyone then
              (select ${NAMED} from letter_delivery join person on person.id = person_id
                where letter_id = letter.id) end as "to",
            (select coalesce(json_agg(mine.circle_id), '[]') from circle_member mine
              where letter.to_everyone and mine.circle_id = letter.circle_id and mine.person_id = $1
                and mine.removed_at is null) as circles,
            (select coalesce(json_agg(one order by one.place), '[]')
               from (select ${MEDIA}, place from media join letter_media on media_id = id where letter_id = letter.id) one
            ) as media,
            case when letter.from_id = $1 then
              (select coalesce(json_agg(json_build_object(
                        'person', ${NAMED},
                        'status', case when stopped_at is not null then 'not_delivered'
                                       when ${waitsForItsSender('letter_delivery')} then 'waits_for_you'
                                       when ${hasLanded('letter_delivery', '$3')} then 'landed'
                                       else 'on_its_way' end,
                        'landsAt', ${isoTime('lands_at')},
                        'landsOn', ${day('lands_on')}) order by person.name, person.id), '[]')
                 from letter_delivery join person on person.id = person_id where letter_id = letter.id) end as deliveries
       from letter where letter.id = any($2::uuid[]) and ${maySeeLetter('$1', '$3')}`,
    [viewer, letterIds, now.toISOString()],
  )
  return letters.map(({ opensAt, ...letter }) => ({ ...leaveOutNulls(letter), ...(opensAt !== null && { opensAt }) }))
}

/** How many that they sent haven't arrived everywhere, which their `deliveries` tell them too. */
export async function countSentOnTheWay(db: DatabasePort, sender: PersonId, now: Date): Promise<number> {
  const [counted] = await db.query<{ count: number }>(
    `select count(*)::int as count from letter
      where letter.from_id = $1 and ${maySeeLetter('$1', '$2')} and exists (
        select 1 from letter_delivery going where going.letter_id = letter.id and going.stopped_at is null
           and (${waitsForItsSender('going')} or not ${hasLanded('going', '$2')}))`,
    [sender, now.toISOString()],
  )
  return counted?.count ?? 0
}

/** What is still coming to them, the soonest first. Asks for nothing they may not know yet, and leaves out what waits. */
export async function readEnvelopes(db: DatabasePort, viewer: PersonId, now: Date): Promise<Envelope[]> {
  const coming = await db.query<Found<Envelope>>(
    `select letter.id, ${NAMED} as "from", ${forChild('letter', '$1')} as "forChild", true as "onItsWay", ${day('coming.lands_on')} as "landsOn"
       from letter_delivery coming
       join letter on letter.id = coming.letter_id
       join person on person.id = letter.from_id
      where coming.person_id = $1 and ${isComing('coming', '$1', '$2')}
      order by coming.lands_on, letter.id`,
    [viewer, now.toISOString()],
  )
  return coming.map(leaveOutNulls)
}

export interface LandedLetter {
  id: LetterId
  /** As the reader calls them. Null once they have closed their account. */
  from: string | null
  landedAt: string
}
const MOST_LANDED = 50

export async function landedFor(
  db: DatabasePort,
  reader: PersonId,
  { since, now }: { since: Date; now: Date },
): Promise<LandedLetter[]> {
  return db.query<LandedLetter>(
    `select letter.id, coalesce(called.name, person.name) as "from", ${isoTime('landed.lands_at')} as "landedAt"
       from letter_delivery landed
       join letter on letter.id = landed.letter_id
       join person on person.id = letter.from_id
       left join call_name called
         on called.circle_id = letter.circle_id and called.caller_id = $1 and called.person_id = person.id
      where landed.person_id = $1 and landed.lands_at > $3::timestamptz and ${maySeeLetter('$1', '$2')}
      order by landed.lands_at desc, letter.id limit ${String(MOST_LANDED)}`,
    [reader, now.toISOString(), since.toISOString()],
  )
}
