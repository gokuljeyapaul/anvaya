import type { CircleId, Input, Language, Output, Person, PersonId } from '@anvaya/shared'
import { createSecretToken, hashToken } from '../../access/secret-token'
import type { DatabasePort, SignedIn, SignInPort } from '../../integrations/ports'
import { handOverConsent } from '../consent'
import type { Messages } from '../messages'
import { handOverStories } from '../stories'
import { isoTime } from '../time'

export interface InvitationsNeeds {
  db: DatabasePort
  signIn: SignInPort
  messages: Pick<Messages, 'invitation'>
  webOrigin: string
}

export type Joined = { person: Person; token: string } | 'link_unusable' | 'email_taken'

interface Invitation {
  id: string
  circleId: CircleId
  circleName: string
  invitedBy: PersonId
  inviterName: string
  email: string
  /** Someone already in the circle without a login. Null for someone new. */
  personId: PersonId | null
  name: string
  callName: string | null
  language: Language
  expiresAt: string
}

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

export function createInvitations({ db, signIn, messages, webOrigin }: InvitationsNeeds) {
  /** A new login, or one left over from a join that was interrupted. Never a login someone already uses. */
  async function loginToJoinWith(email: string, password: string): Promise<SignedIn | null> {
    const created = await signIn.signUp({ email, password })
    if (created) return created
    const existing = await signIn.signIn({ email, password })
    if (!existing) return null
    const taken = await db.query('select 1 from person where login_id = $1', [existing.loginId])
    if (taken.length === 0) return existing
    await signIn.endSession(existing.sessionToken)
    return null
  }

  return {
    /** A new invitation replaces the last. False for someone who isn't in the circle, or already has a login. */
    async invite(inviter: PersonId, { circleId, email, who }: Input<'invite'>): Promise<boolean> {
      const { token, hash } = await createSecretToken()
      const to = email.toLowerCase()
      const personId = who.kind === 'already_here' ? who.personId : null
      const newcomer = who.kind === 'new' ? who : null

      const invitation = await db.transaction(async (tx) => {
        if (personId !== null && !(await isWaitingToJoin(tx, circleId, personId))) return null
        await tx.query(
          `update invitation set expires_at = now()
            where circle_id = $1 and person_id is not distinct from $2::uuid and ($2::uuid is not null or email = $3)
              and joined_at is null and expires_at > now()`,
          [circleId, personId, to],
        )
        await tx.query(
          `insert into invitation (circle_id, person_id, invited_by, email, token_hash, expires_at, name, call_name, language)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            circleId,
            personId,
            inviter,
            to,
            hash,
            new Date(Date.now() + LIFETIME_MS).toISOString(),
            newcomer?.name ?? null,
            newcomer?.callName ?? null,
            newcomer?.language ?? null,
          ],
        )
        return findOpen(tx, hash)
      })
      if (!invitation) return false
      const { name, inviterName: invitedBy, circleName } = invitation
      // After "#", so browsers keep the token out of requests, logs and referrers.
      messages.invitation({ to, name, invitedBy, circleName, linkUrl: `${webOrigin}/join#${token}` })
      return true
    },

    /** Only looks. Null when it is no longer good. */
    async see({ token }: Input<'seeInvitation'>): Promise<Output<'seeInvitation'> | null> {
      const invitation = await findOpen(db, await hashToken(token))
      return invitation && { ...invitation, invitedBy: invitation.inviterName }
    },

    async decline({ token }: Input<'declineInvitation'>): Promise<boolean> {
      const invitation = await findOpen(db, await hashToken(token))
      if (!invitation) return false
      const declined = await db.query(
        'update invitation set declined_at = now() where id = $1 and joined_at is null and declined_at is null returning 1',
        [invitation.id],
      )
      return declined.length === 1
    },

    /** For someone without an account. Everything they already told stays theirs. */
    async join({ token, password }: Input<'join'>): Promise<Joined> {
      const hash = await hashToken(token)
      const invitation = await findOpen(db, hash)
      if (!invitation) return 'link_unusable'
      const login = await loginToJoinWith(invitation.email, password)
      if (!login) return 'email_taken'

      const person = await db.transaction(async (tx) => {
        const mine = await claim(tx, hash)
        if (!mine) return null
        if (mine.personId !== null) return giveLogin(tx, mine.personId, login.loginId)
        const [created] = await tx.query<Person>(
          `insert into person (login_id, name, language) values ($1, $2, $3)
           returning id, name, language, true as joined`,
          [login.loginId, mine.name, mine.language],
        )
        if (!created) throw new Error('An insert returned no person')
        await addMember(tx, mine, created.id)
        return created
      })
      return person ? { person, token: login.sessionToken } : 'link_unusable'
    },

    /** For someone signed in. False unless it was sent to the email they sign in with. */
    async accept(personId: PersonId, { token }: Input<'acceptInvitation'>): Promise<boolean> {
      const hash = await hashToken(token)
      const invitation = await findOpen(db, hash)
      if (invitation?.email !== (await emailOf(personId))) return false

      return db.transaction(async (tx) => {
        const already = await tx.query(
          'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
          [invitation.circleId, personId],
        )
        if (already.length > 0) return false
        const mine = await claim(tx, hash)
        if (!mine) return false
        await addMember(tx, mine, personId)
        if (mine.personId !== null) await replace(tx, mine.circleId, mine.personId, personId)
        return true
      })
    },
  }

  async function emailOf(personId: PersonId): Promise<string> {
    const [person] = await db.query<{ loginId: string }>('select login_id as "loginId" from person where id = $1', [
      personId,
    ])
    if (!person) throw new Error('A signed-in person disappeared')
    return (await signIn.emailOf(person.loginId)).toLowerCase()
  }
}

export type Invitations = ReturnType<typeof createInvitations>

const OPEN = `
  select invitation.id, invitation.circle_id as "circleId", circle.name as "circleName",
         invitation.invited_by as "invitedBy", inviter.name as "inviterName", invitation.email,
         invitation.person_id as "personId", coalesce(person.name, invitation.name) as name,
         invitation.call_name as "callName", coalesce(person.language, invitation.language) as language,
         ${isoTime('invitation.expires_at')} as "expiresAt"
    from invitation
    join circle on circle.id = invitation.circle_id
    join person inviter on inviter.id = invitation.invited_by
    left join person on person.id = invitation.person_id
   where invitation.token_hash = $1 and invitation.expires_at > now()
     and invitation.joined_at is null and invitation.declined_at is null
     and (invitation.person_id is null or (person.login_id is null and exists (
           select 1 from circle_member member
            where member.circle_id = circle.id and member.person_id = person.id and member.removed_at is null)))`

async function findOpen(db: DatabasePort, hash: string): Promise<Invitation | null> {
  const [invitation] = await db.query<Invitation>(OPEN, [hash])
  return invitation ?? null
}

/** Uses the invitation up. Only one caller gets it, even when two arrive together. */
async function claim(tx: DatabasePort, hash: string): Promise<Invitation | null> {
  const [invitation] = await tx.query<Invitation>(`${OPEN} for update of invitation`, [hash])
  if (!invitation) return null
  await tx.query('update invitation set joined_at = now() where id = $1', [invitation.id])
  return invitation
}

async function isWaitingToJoin(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<boolean> {
  const rows = await tx.query(
    `select 1 from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.person_id = $2 and member.removed_at is null and person.login_id is null
        for update of person`,
    [circleId, personId],
  )
  return rows.length > 0
}

async function giveLogin(tx: DatabasePort, personId: PersonId, loginId: string): Promise<Person | null> {
  const [person] = await tx.query<Person>(
    `update person set login_id = $2 where id = $1 and login_id is null
     returning id, name, language, true as joined`,
    [personId, loginId],
  )
  return person ?? null
}

/** Adds someone, or welcomes them back after being removed. */
async function addMember(
  tx: DatabasePort,
  { circleId, invitedBy, callName }: Invitation,
  personId: PersonId,
): Promise<void> {
  await tx.query(
    `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')
     on conflict (circle_id, person_id) do update set removed_at = null`,
    [circleId, personId],
  )
  if (callName === null) return
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, invitedBy, personId, callName],
  )
}

/** Someone who was here without a login turns out to have an account. Everything becomes that account's. */
async function replace(tx: DatabasePort, circleId: CircleId, before: PersonId, now: PersonId): Promise<void> {
  await handOverStories(tx, before, now)
  await handOverConsent(tx, before, now)
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name)
     select circle_id, caller_id, $3, name from call_name where circle_id = $1 and person_id = $2
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, before, now],
  )
  await tx.query('update invitation set person_id = $2 where person_id = $1', [before, now])
  await tx.query('delete from person where id = $1', [before])
}
