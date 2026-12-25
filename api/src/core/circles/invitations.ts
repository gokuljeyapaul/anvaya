import type { CircleId, Input, Language, Output, Person, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { createSecretToken, hashToken } from '../../access/secret-token'
import type { DatabasePort, SignedIn, SignInPort } from '../../integrations/ports'
import { handOverConsent } from '../consent'
import { handOverLetters } from '../letters'
import { handOverMedia } from '../media'
import type { Messages } from '../messages'
import { handOverStories } from '../stories'
import { isoTime } from '../time'
import { addMember, hasRoom, lockCircle, saveCallName } from './places'
import type { CircleLimits } from './places'

export interface InvitationsNeeds {
  db: DatabasePort
  signIn: SignInPort
  messages: Pick<Messages, 'invitation' | 'sendsEmail'>
  webOrigin: string
  limits: CircleLimits
  /** Whether the account behind a login has closed, and the login itself is still to go. */
  isClosing: (loginId: string) => Promise<boolean>
}

type NoEntry = 'link_unusable' | 'circle_full'
export type Joined = { person: Person; token: string } | NoEntry | 'email_taken'

interface LoginToJoinWith extends SignedIn {
  /** Made by this very join, so it is ours to undo. */
  isNew: boolean
}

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

export function createInvitations({ db, signIn, messages, webOrigin, limits, isClosing }: InvitationsNeeds) {
  /** A new login, or one left over from a join that was interrupted. Never a login someone already uses. */
  async function loginToJoinWith(email: string, password: string): Promise<LoginToJoinWith | null> {
    const created = await signIn.signUp({ email, password })
    if (created) return { ...created, isNew: true }
    const existing = await signIn.signIn({ email, password })
    if (!existing) return null
    const taken = await db.query('select 1 from person where login_id = $1', [existing.loginId])
    if (taken.length === 0 && !(await isClosing(existing.loginId))) return { ...existing, isNew: false }
    await signIn.endSession(existing.sessionToken)
    return null
  }

  /** The circle filled up while they were joining. A login left behind would stand in the way next time. */
  async function undoLogin({ isNew, loginId, sessionToken }: LoginToJoinWith): Promise<void> {
    // Pressing "join" twice can share one login, and the other press may have found a place.
    const used = await db.query('select 1 from person where login_id = $1', [loginId])
    if (isNew && used.length === 0) await signIn.removeLogin(loginId)
    else await signIn.endSession(sessionToken)
  }

  /** Someone already in the circle has their place. */
  const fits = async (tx: DatabasePort, { personId, circleId }: Invitation) =>
    personId !== null || (await hasRoom(tx, circleId, limits))

  async function whyNotInvite(tx: DatabasePort, inviter: PersonId, circleId: CircleId, personId: PersonId | null) {
    if (!(await isStillCore(tx, inviter, circleId))) return 'not_found'
    if (personId !== null) return (await isWaitingToJoin(tx, circleId, personId)) ? null : 'invalid_request'
    return (await hasRoom(tx, circleId, limits)) ? null : 'circle_full'
  }

  /** Uses the invitation up. Only one caller gets it, even when two arrive together. A full circle leaves it good. */
  async function claim(tx: DatabasePort, hash: string): Promise<Invitation | NoEntry> {
    const [invitation] = await tx.query<Invitation>(`${OPEN} for update of invitation`, [hash])
    if (!invitation) return 'link_unusable'
    if (!(await fits(tx, invitation))) return 'circle_full'
    await tx.query('update invitation set joined_at = now() where id = $1', [invitation.id])
    return invitation
  }

  return {
    /** A new invitation replaces the last. More may be invited than fit, but nobody new once the circle is full. */
    async invite(inviter: PersonId, { circleId, email, who }: Input<'invite'>): Promise<Invited | Refused> {
      const { token, hash } = await createSecretToken()
      const to = email.toLowerCase()
      const personId = who.kind === 'already_here' ? who.personId : null
      const newcomer = who.kind === 'new' ? who : null

      const invitation = await db.transaction(async (tx) => {
        await lockCircle(tx, circleId)
        const refused = await whyNotInvite(tx, inviter, circleId, personId)
        if (refused) return refused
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
        const saved = await findOpen(tx, hash)
        if (!saved) throw new Error('An invitation disappeared while being made')
        return saved
      })
      if (typeof invitation === 'string') return invitation
      const { name, inviterName: invitedBy, circleName } = invitation
      // After "#", so browsers keep the token out of requests, logs and referrers.
      const linkUrl = `${webOrigin}/join#${token}`
      if (!messages.sendsEmail) return { linkUrl }
      messages.invitation({ to, name, invitedBy, circleName, linkUrl })
      return { linkUrl: null }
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
      if (!(await fits(db, invitation))) return 'circle_full'
      const login = await loginToJoinWith(invitation.email, password)
      if (!login) return 'email_taken'

      const person = await db.transaction(async (tx) => {
        await lockCircle(tx, invitation.circleId)
        const mine = await claim(tx, hash)
        if (typeof mine === 'string') return mine
        if (mine.personId !== null) return giveLogin(tx, mine.personId, login.loginId)
        const [created] = await tx.query<Person>(
          `insert into person (login_id, name, language) values ($1, $2, $3)
           returning id, name, language, true as joined`,
          [login.loginId, mine.name, mine.language],
        )
        if (!created) throw new Error('An insert returned no person')
        await welcome(tx, mine, created.id)
        return created
      })
      if (person === 'circle_full') await undoLogin(login)
      return typeof person === 'string' ? person : { person, token: login.sessionToken }
    },

    /** For someone signed in. Only good when it was sent to the email they sign in with. */
    async accept(personId: PersonId, { token }: Input<'acceptInvitation'>): Promise<'accepted' | NoEntry> {
      const hash = await hashToken(token)
      const invitation = await findOpen(db, hash)
      if (invitation?.email !== (await emailOf(personId))) return 'link_unusable'

      return db.transaction(async (tx) => {
        await lockCircle(tx, invitation.circleId)
        const already = await tx.query(
          'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
          [invitation.circleId, personId],
        )
        if (already.length > 0) return 'link_unusable'
        const mine = await claim(tx, hash)
        if (typeof mine === 'string') return mine
        await welcome(tx, mine, personId)
        if (mine.personId !== null) await replace(tx, mine.circleId, mine.personId, personId)
        return 'accepted'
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

interface Invited {
  /** For whoever invited them to pass on. Null when an email carries it. */
  linkUrl: string | null
}
type Refused = 'not_found' | 'invalid_request' | 'circle_full'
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

async function isWaitingToJoin(tx: DatabasePort, circleId: CircleId, personId: PersonId): Promise<boolean> {
  const rows = await tx.query(
    `select 1 from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.person_id = $2 and member.removed_at is null and person.login_id is null
        for update of person`,
    [circleId, personId],
  )
  return rows.length > 0
}

async function giveLogin(tx: DatabasePort, personId: PersonId, loginId: string): Promise<Person | 'link_unusable'> {
  const [person] = await tx.query<Person>(
    `update person set login_id = $2 where id = $1 and login_id is null
     returning id, name, language, true as joined`,
    [personId, loginId],
  )
  return person ?? 'link_unusable'
}

/** Adds someone new, or someone who left. */
async function welcome(
  tx: DatabasePort,
  { circleId, invitedBy, callName }: Invitation,
  personId: PersonId,
): Promise<void> {
  await addMember(tx, circleId, personId)
  if (callName !== null) await saveCallName(tx, { circleId, callerId: invitedBy, personId, name: callName })
}

/** Someone who was here without a login turns out to have an account. Everything becomes that account's. */
async function replace(tx: DatabasePort, circleId: CircleId, before: PersonId, now: PersonId): Promise<void> {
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
