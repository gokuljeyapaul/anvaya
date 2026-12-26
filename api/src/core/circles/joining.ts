import type { Person, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { suggest } from '../tags'
import type { Invitation } from './open-invitations'
import { addMember, saveCallName, takePlace } from './places'

/** How somebody comes into a circle with an invitation that has just been claimed. */

export async function addNewcomer(tx: DatabasePort, invitation: Invitation, loginId: string): Promise<Person> {
  // The name was looked at with the invitation, and whoever joins has just read that everything is checked.
  const [person] = await tx.query<Person>(
    `insert into person (login_id, name, language, agreed_at) values ($1, $2, $3, now()) returning id, name, language, true as joined`,
    [loginId, invitation.name, invitation.language],
  )
  if (!person) throw new Error('An insert returned no person')
  await welcome(tx, invitation, person.id)
  return person
}

/** To someone who is in the circle already. `claim` has just seen that they have none. */
export async function giveLogin(tx: DatabasePort, { id, circleId, personId, invitedBy }: Invitation, loginId: string) {
  if (personId === null) throw new Error('This invitation is for someone new')
  // Their place comes before they do, as when somebody writes to them, so the two can't wait for each other.
  await takePlace(tx, { circleId, personId, invitedBy })
  const [person] = await tx.query<Person>(
    `update person set login_id = $2, agreed_at = now() where id = $1 and login_id is null
     returning id, name, language, true as joined`,
    [personId, loginId],
  )
  if (!person) throw new Error('A place was taken twice')
  // From now on it is their own name, whoever gave it to them.
  await tx.query('update safety_check set author_id = person_id where person_id = $1', [personId])
  await suggest(tx, id, { circleId, personId })
  return person
}

/**
 * Adds someone new, or someone who left. The invitation holds a name and maybe an email, so it remembers whose they are
 * and goes with their account.
 */
export async function welcome(
  tx: DatabasePort,
  { id, circleId, invitedBy, callName }: Invitation,
  personId: PersonId,
): Promise<void> {
  await addMember(tx, { circleId, personId, invitedBy })
  await tx.query('update invitation set person_id = $2 where id = $1 and person_id is null', [id, personId])
  if (callName !== null) await saveCallName(tx, { circleId, callerId: invitedBy, personId, name: callName })
  await suggest(tx, id, { circleId, personId })
}
