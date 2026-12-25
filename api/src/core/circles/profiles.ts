import type { Input, MediaId, PersonId, Profile } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import { checkFor } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import { leaveOutCheck } from '../for-child'
import type { Unchecked } from '../for-child'
import type { MediaDoor } from '../media'
import type { Checking } from '../safety'

export const CITY = `case when person.city_name is not null
  then json_build_object('name', person.city_name, 'country', person.city_country) end`

/** Only for themselves: others read `person.name`, and see `person.picture_id`. */
const PROFILE = `person.id, coalesce(person.wanted_name, person.name) as name, person.language, person.login_id is not null as joined, ${CITY} as city,
  person.time_zone as "timeZone", coalesce(person.wanted_picture_id, person.picture_id) as "pictureId",
  ${checkFor({ kind: 'person', id: 'person.id' }, 'person.id')} as check`

/** What each person says about themselves. Only they see their time zone. */
export function createProfiles(
  db: DatabasePort,
  media: Pick<MediaDoor, 'mayBePicture' | 'drop' | 'emptyTrash'>,
  safety: Pick<Checking, 'mark' | 'settled'>,
) {
  const see = async (personId: PersonId) =>
    only(await db.query<Unchecked<Profile>>(`select ${PROFILE} from person where id = $1`, [personId]))
  const mayChange = async (tx: DatabasePort, owner: PersonId, from: MediaId | null, to: MediaId | null) =>
    to === null || to === from || (await media.mayBePicture(tx, owner, to))

  return {
    see,

    /** Null when the picture isn't a ready one of their own, or is used elsewhere. The one it replaces is deleted. */
    async update(personId: PersonId, wanted: Input<'updateProfile'>): Promise<Profile | null> {
      const { name, language, timeZone, pictureId } = wanted
      const { name: city = null, country = null } = wanted.city ?? {}
      const updated = await db.transaction(async (tx) => {
        await mustStillBeHere(tx, personId)
        const [before] = await tx.query<Shown>(
          `select picture_id as shown, wanted_picture_id as wanted, coalesce(wanted_name, name) as name
             from person where id = $1 for no key update`,
          [personId],
        )
        if (!before) throw new Error('A signed-in person disappeared')
        const { old, isNamed, isPictured, over } = changesIn(before, name, pictureId)
        if (!(await mayChange(tx, personId, old, pictureId))) return null
        await tx.query(
          `update person set wanted_name = case when $2::boolean then $3 else wanted_name end, language = $4,
                  city_name = $5, city_country = $6, time_zone = $7,
                  wanted_picture_id = case when $8::boolean then $9::uuid else wanted_picture_id end
            where id = $1`,
          [...[personId, isNamed, name, language], ...[city, country, timeZone, isPictured, pictureId]],
        )
        for (const id of over) if (id !== null) await media.drop(tx, id)
        const isChanged = isNamed || pictureId !== old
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

function changesIn({ name, shown, wanted }: Shown, newName: string, picture: MediaId | null) {
  const old = wanted ?? shown
  const isPictured = picture !== null && picture !== old
  // The one that others see stays until the new one was looked at.
  const over = picture === null ? [wanted, shown] : isPictured ? [wanted] : []
  return { old, isNamed: newName !== name, isPictured, over }
}

interface Shown {
  name: string
  shown: MediaId | null
  wanted: MediaId | null
}

function only([profile]: Unchecked<Profile>[]): Profile {
  if (!profile) throw new Error('A signed-in person disappeared')
  return leaveOutCheck(profile)
}
