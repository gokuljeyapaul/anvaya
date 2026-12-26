import type { Circle, CircleId, Member, PersonId } from '@anvaya/shared'
import { checkFor, cityFor, maySeePictureOf, nameFor } from '../../access/safe'
import { tagFor } from '../../access/seeing-tags'
import type { DatabasePort } from '../../integrations/ports'
import { leaveOutCheck } from '../for-child'
import type { Unchecked } from '../for-child'
import { named } from '../named'

/** The circle as one person sees it: names like "Appa" belong to whoever is looking. */
export async function findCircle(db: DatabasePort, viewer: PersonId, circleId: CircleId): Promise<Circle | null> {
  const [circle] = await db.query<Unchecked<Omit<Circle, 'members'>>>(
    `select id, ${nameFor('circle', '$2')} as name, without_children as "withoutChildren", ${checkFor({ kind: 'circle', id: 'circle.id' }, '$2')} as check
       from circle where id = $1`,
    [circleId, viewer],
  )
  if (!circle) return null

  return { ...leaveOutCheck(circle), members: await readMembers(db, viewer, circleId) }
}

/** The same for one of them. Null when they aren't in it. */
export async function seeMember(
  db: DatabasePort,
  viewer: PersonId,
  { circleId, personId }: { circleId: CircleId; personId: PersonId },
): Promise<Member | null> {
  return (await readMembers(db, viewer, circleId, personId))[0] ?? null
}

/** Everybody, or only one of them. */
function readMembers(
  db: DatabasePort,
  viewer: PersonId,
  circleId: CircleId,
  only: PersonId | null = null,
): Promise<Member[]> {
  return db.query<Member>(
    `select person.id, ${nameFor('person', '$2')} as name, person.language, person.login_id is not null as joined, ${cityFor('$2')} as city,
            case when ${maySeePictureOf('person.id', '$2')} then person.picture_id end as "pictureId",
            member.role, (select ${tagFor('$2')} from tag
              where tag.circle_id = $1 and tag.person_id = person.id and not tag.is_suggestion) as tag, called.name as "callName", case when host.id is not null then ${named('host')} end as "invitedBy",
            case when member.was_here_before and person.login_id is not null and person.id <> $2 then
              case when said.is_them is null then 'waiting' when not said.is_them then 'no'
                   when said.said_themselves then 'yes' else 'invited' end end as confirmed
       from circle_member member
       join person on person.id = member.person_id
       left join circle_member inviter on inviter.circle_id = member.circle_id
        and inviter.person_id = member.invited_by and inviter.removed_at is null
       left join person host on host.id = inviter.person_id
       left join call_name called
         on called.circle_id = member.circle_id and called.person_id = member.person_id and called.caller_id = $2
       left join member_confirmation said
         on said.circle_id = member.circle_id and said.person_id = member.person_id and said.said_by = $2
      where member.circle_id = $1 and member.removed_at is null and ($3::uuid is null or member.person_id = $3)
      order by member.role <> 'core', person.name, person.id`,
    [circleId, viewer, only],
  )
}

export async function seeCircle(...which: Parameters<typeof findCircle>): Promise<Circle> {
  const circle = await findCircle(...which)
  if (!circle) throw new Error('A circle disappeared while being read')
  return circle
}
