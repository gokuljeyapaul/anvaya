import type { Person, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { handOverConsent } from '../consent'
import { handOverLetters } from '../letters'
import { handOverMedia } from '../media'
import { handOverStories } from '../stories'
import type { Invitation } from './invitations'
import { addMember, saveCallName, takePlace } from './places'

/** How somebody comes into a circle with an invitation that has just been claimed. */

export async function addNewcomer(tx: DatabasePort, invitation: Invitation, loginId: string): Promise<Person> {
  const [person] = await tx.query<Person>(
    `insert into person (login_id, name, language) values ($1, $2, $3) returning id, name, language, true as joined`,
    [loginId, invitation.name, invitation.language],
  )
  if (!person) throw new Error('An insert returned no person')
  await welcome(tx, invitation, person.id)
  return person
}

/** To someone who is in the circle already. `claim` has just seen that they have none. */
export async function giveLogin(tx: DatabasePort, { circleId, personId, invitedBy }: Invitation, loginId: string) {
  if (personId === null) throw new Error('This invitation is for someone new')
  // Their place comes before they do, as when somebody writes to them, so the two can't wait for each other.
  await takePlace(tx, { circleId, personId, invitedBy })
  const [person] = await tx.query<Person>(
    `update person set login_id = $2 where id = $1 and login_id is null
     returning id, name, language, true as joined`,
    [personId, loginId],
  )
  if (!person) throw new Error('A place was taken twice')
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
  await tx.query('update invitation set person_id = coalesce(person_id, $2) where id = $1', [id, personId])
  if (callName !== null) await saveCallName(tx, { circleId, callerId: invitedBy, personId, name: callName })
}

/** Someone who was here without a login turns out to have an account. Everything becomes that account's. */
export async function takeOver(
  tx: DatabasePort,
  { circleId, invitedBy }: Invitation,
  before: PersonId,
  now: PersonId,
): Promise<void> {
  await takePlace(tx, { circleId, personId: now, invitedBy })
  // Whoever is just writing to them is waited for, and nobody else begins.
  await tx.query('select 1 from circle_member where person_id = $1 for update', [before])
  await handOverStories(tx, before, now)
  await handOverLetters(tx, before, now)
  await handOverMedia(tx, before, now)
  await handOverConsent(tx, before, now)
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name)
     select circle_id, caller_id, $3, name from call_name where circle_id = $1 and person_id = $2
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, before, now],
  )
  await handOverCity(tx, before, now)
  await tx.query('update invitation set person_id = $2 where person_id = $1', [before, now])
  await tx.query('delete from person where id = $1', [before])
}

/** What others said about where they live counts only while they have said nothing themselves. */
async function handOverCity(tx: DatabasePort, before: PersonId, now: PersonId): Promise<void> {
  await tx.query(
    `update person set city_name = said.city_name, city_country = said.city_country,
            time_zone = coalesce(person.time_zone, said.time_zone)
       from person said where said.id = $1 and person.id = $2 and person.city_name is null`,
    [before, now],
  )
}
