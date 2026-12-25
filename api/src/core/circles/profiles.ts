import type { Input, PersonId, Profile } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

export const CITY = `case when person.city_name is not null
  then json_build_object('name', person.city_name, 'country', person.city_country) end`

const PROFILE = `person.id, person.name, person.language, person.login_id is not null as joined, ${CITY} as city,
  person.time_zone as "timeZone"`

/** What each person says about themselves. Only they see their time zone. */
export function createProfiles(db: DatabasePort) {
  return {
    see: async (personId: PersonId) =>
      only(await db.query<Profile>(`select ${PROFILE} from person where id = $1`, [personId])),

    async update(personId: PersonId, { name, language, city, timeZone }: Input<'updateProfile'>): Promise<Profile> {
      return only(
        await db.query<Profile>(
          `update person set name = $2, language = $3, city_name = $4, city_country = $5, time_zone = $6
            where id = $1 returning ${PROFILE}`,
          [personId, name, language, city?.name ?? null, city?.country ?? null, timeZone],
        ),
      )
    },
  }
}

export type Profiles = ReturnType<typeof createProfiles>

function only([profile]: Profile[]): Profile {
  if (!profile) throw new Error('A signed-in person disappeared')
  return profile
}
