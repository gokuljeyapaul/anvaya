import type { CircleId, Invited, Language, PersonId } from '@anvaya/shared'
import { isFine, isSafeFor } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import { isoTime } from '../time'

export interface Invitation {
  id: string
  circleId: CircleId
  circleName: string
  invitedBy: PersonId
  inviterName: string
  /** Null when the link is passed on by hand. */
  email: string | null
  /** Someone already in the circle without a login. Null for someone new. */
  personId: PersonId | null
  name: string
  callName: string | null
  language: Language
  expiresAt: string
}

const LOOKED_AT = isFine({ kind: 'invitation', id: 'invitation.id' })

/** As SQL: those that are still good. Nobody is asked in by one before it was looked at. */
export const openWhere = (which: string, visible = LOOKED_AT) => `
  select invitation.id, invitation.circle_id as "circleId", circle.name as "circleName",
         invitation.invited_by as "invitedBy", inviter.name as "inviterName", invitation.email,
         invitation.person_id as "personId", coalesce(person.name, invitation.name) as name,
         invitation.call_name as "callName", coalesce(person.language, invitation.language) as language,
         ${isoTime('invitation.expires_at')} as "expiresAt"
    from invitation
    join circle on circle.id = invitation.circle_id
    join person inviter on inviter.id = invitation.invited_by
    left join person on person.id = invitation.person_id
   where ${which} and ${visible} and circle.shut_at is null and person.shut_at is null and invitation.expires_at > now()
     and invitation.joined_at is null and invitation.declined_at is null
     and (invitation.person_id is null or (person.login_id is null and exists (
           select 1 from circle_member member
            where member.circle_id = circle.id and member.person_id = person.id and member.removed_at is null)))`

/** Expects the hash of its token as $1. */
export const OPEN = openWhere('invitation.token_hash = $1')

export async function findOpen(db: DatabasePort, hash: string): Promise<Invitation | null> {
  const [invitation] = await db.query<Invitation>(OPEN, [hash])
  return invitation ?? null
}

/** For whoever runs the circle. An email is only for whoever typed it in. */
export function readInvited(db: DatabasePort, viewer: PersonId, circleId: CircleId): Promise<Invited[]> {
  return db.query<Invited>(
    `select id, name, "expiresAt", case when "invitedBy" = $2 then email end as email,
            case when "inviterName" is not null then
              json_build_object('personId', "invitedBy", 'name', "inviterName") end as "invitedBy"
       from (${openWhere('invitation.circle_id = $1', isSafeFor({ kind: 'invitation', id: 'invitation.id', author: 'invitation.invited_by' }, '$2'))}) open order by name, id`,
    [circleId, viewer],
  )
}
