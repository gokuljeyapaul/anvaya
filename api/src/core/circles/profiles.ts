import type { City, Input, MediaId, PersonId, Profile } from '@anvaya/shared'
import { AccountClosed, mustStillBeHere } from '../../access/still-in'
import { checkFor, OWN_CITY } from '../../access/safe'
import { peopleAround, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { leaveOutCheck } from '../for-child'
import type { Unchecked } from '../for-child'
import type { MediaDoor } from '../media'
import type { Checking } from '../safety'
import { isoTime } from '../time'

/** Only for themselves: others read what stands in the row until the new one was looked at. */
const PROFILE = `person.id, coalesce(person.wanted_name, person.name) as name, person.language, person.login_id is not null as joined, ${OWN_CITY} as city,
  person.time_zone as "timeZone", coalesce(person.wanted_picture_id, person.picture_id) as "pictureId",
  ${checkFor({ kind: 'person', id: 'person.id' }, 'person.id')} as check,
  case when person.opened_again_at > now() - interval '30 days' then ${isoTime('person.opened_again_at')} end as "openedAgainAt"`

/** What each person says about themselves. Only they see their time zone. */
export function createProfiles(
  db: DatabasePort,
  media: Pick<MediaDoor, 'mayBePicture' | 'drop' | 'emptyTrash'>,
  safety: Pick<Checking, 'mark' | 'settled'>,
) {
  const see = async (personId: PersonId) =>
    only(await db.query<ProfileRow>(`select ${PROFILE} from person where id = $1`, [personId]))
  const mayChange = async (tx: DatabasePort, owner: PersonId, from: MediaId | null, to: MediaId | null) =>
    to === null || to === from || (await media.mayBePicture(tx, owner, to))

  return {
    see,

    /** Null when the picture isn't a ready one of their own, or is used elsewhere. The one it replaces is deleted. */
    async update(personId: PersonId, wanted: Input<'updateProfile'>): Promise<Profile | null> {
      const { name, language, city, timeZone, pictureId } = wanted
      const updated = await db.transaction(async (tx) => {
        await mustStillBeHere(tx, personId)
        const [before] = await tx.query<Shown>(
          `select picture_id as shown, wanted_picture_id as wanted, coalesce(wanted_name, name) as name, ${OWN_CITY} as city
             from person where id = $1 for no key update`,
          [personId],
        )
        if (!before) throw new Error('A signed-in person disappeared')
        const { old, isNamed, isPictured, over } = changesIn(before, name, pictureId)
        if (!(await mayChange(tx, personId, old, pictureId))) return null
        await tx.query(
          `update person set wanted_name = case when $2::boolean then $3 else wanted_name end, language = $4,
                  time_zone = $5, wanted_picture_id = case when $6::boolean then $7::uuid else wanted_picture_id end
            where id = $1`,
          [personId, isNamed, name, language, timeZone, isPictured, pictureId],
        )
        await wantCity(tx, personId, city)
        await takeOffScreens(tx, personId, before, { pictureId, city })
        for (const id of over) if (id !== null) await media.drop(tx, id)
        const isChanged = isNamed || pictureId !== old || !isSame(before.city, city)
        if (isChanged) await safety.mark(tx, { kind: 'person', id: personId }, personId)
        return { isChanged }
      })
      media.emptyTrash()
      if (!updated) return null
      if (updated.isChanged) await safety.settled({ kind: 'person', id: personId })
      return see(personId)
    },
  }
}

export type Profiles = ReturnType<typeof createProfiles>

/** What replaces another is only shown once it was looked at. What is taken away goes now. */
async function takeOffScreens(
  tx: DatabasePort,
  person: PersonId,
  { shown, city }: Shown,
  wanted: Pick<Input<'updateProfile'>, 'pictureId' | 'city'>,
) {
  const isLess = (wanted.pictureId === null && shown !== null) || (wanted.city === null && city !== null)
  if (isLess) await startAnew(tx, await peopleAround(tx, person))
}

function changesIn({ name, shown, wanted }: Shown, newName: string, picture: MediaId | null) {
  const old = wanted ?? shown
  const isPictured = picture !== null && picture !== old
  // The one that others see stays until the new one was looked at.
  const over = picture === null ? [wanted, shown] : isPictured ? [wanted] : []
  return { old, isNamed: newName !== name, isPictured, over }
}

const isSame = (one: City | null, other: City | null) => one?.name === other?.name && one?.country === other?.country

/** Others read the one before until this one was looked at. None at all needs no look. */
export async function wantCity(tx: DatabasePort, personId: PersonId, city: City | null): Promise<void> {
  await tx.query(
    `update person set wanted_city = $2::jsonb, city_name = case when $2::jsonb is not null then city_name end,
            city_country = case when $2::jsonb is not null then city_country end
      where id = $1`,
    [personId, city && JSON.stringify({ name: city.name, country: city.country })],
  )
}

type ProfileRow = Unchecked<Omit<Profile, 'openedAgainAt'>> & { openedAgainAt: string | null }

interface Shown {
  name: string
  city: City | null
  shown: MediaId | null
  wanted: MediaId | null
}

function only([profile]: ProfileRow[]): Profile {
  if (!profile?.joined) throw new AccountClosed()
  const { openedAgainAt, ...rest } = profile
  return { ...leaveOutCheck(rest), ...(openedAgainAt && { openedAgainAt }) }
}
