import type { Circle, CircleId, Member, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { CITY } from './profiles'

/** The circle as one person sees it: names like "Appa" belong to whoever is looking. */
export async function seeCircle(db: DatabasePort, viewer: PersonId, circleId: CircleId): Promise<Circle> {
  const [circle] = await db.query<{ name: string }>('select name from circle where id = $1', [circleId])
  if (!circle) throw new Error('A circle disappeared while being read')

  const members = await db.query<Member>(
    `select person.id, person.name, person.language, person.login_id is not null as joined, ${CITY} as city,
            person.picture_id as "pictureId",
            member.role, called.name as "callName"
       from circle_member member
       join person on person.id = member.person_id
       left join call_name called
         on called.circle_id = member.circle_id and called.person_id = member.person_id and called.caller_id = $2
      where member.circle_id = $1 and member.removed_at is null
      order by member.role <> 'core', person.name, person.id`,
    [circleId, viewer],
  )
  return { id: circleId, name: circle.name, members }
}
