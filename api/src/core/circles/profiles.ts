import type { Input, MediaId, PersonId, Profile } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { MediaDoor } from '../media'

export const CITY = `case when person.city_name is not null
  then json_build_object('name', person.city_name, 'country', person.city_country) end`

const PROFILE = `person.id, person.name, person.language, person.login_id is not null as joined, ${CITY} as city,
  person.time_zone as "timeZone", person.picture_id as "pictureId"`

/** What each person says about themselves. Only they see their time zone. */
export function createProfiles(db: DatabasePort, media: Pick<MediaDoor, 'mayBePicture' | 'drop' | 'emptyTrash'>) {
  const mayChange = async (tx: DatabasePort, owner: PersonId, from: MediaId | null, to: MediaId | null) =>
    to === null || to === from || (await media.mayBePicture(tx, owner, to))

  return {
    see: async (personId: PersonId) =>
      only(await db.query<Profile>(`select ${PROFILE} from person where id = $1`, [personId])),

    /** Null when the picture isn't a ready one of their own, or is used elsewhere. The one it replaces is deleted. */
    async update(personId: PersonId, wanted: Input<'updateProfile'>): Promise<Profile | null> {
      const { name, language, city, timeZone, pictureId } = wanted
      const updated = await db.transaction(async (tx) => {
        await mustStillBeHere(tx, personId)
        const [before] = await tx.query<{ pictureId: MediaId | null }>(
          'select picture_id as "pictureId" from person where id = $1 for no key update',
          [personId],
        )
        const old = before?.pictureId ?? null
        if (!(await mayChange(tx, personId, old, pictureId))) return null
        const profile = only(
          await tx.query<Profile>(
            `update person set name = $2, language = $3, city_name = $4, city_country = $5, time_zone = $6,
                    picture_id = $7
              where id = $1 returning ${PROFILE}`,
            [personId, name, language, city?.name ?? null, city?.country ?? null, timeZone, pictureId],
          ),
        )
        if (old !== null && old !== pictureId) await media.drop(tx, old)
        return profile
      })
      media.emptyTrash()
      return updated
    },
  }
}

export type Profiles = ReturnType<typeof createProfiles>

function only([profile]: Profile[]): Profile {
  if (!profile) throw new Error('A signed-in person disappeared')
  return profile
}
