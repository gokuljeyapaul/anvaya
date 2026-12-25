import type { CircleId, Input, Language, Output, Person, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { hashToken, signedWith } from '../../access/secret-token'
import type { DatabasePort, SignedIn, SignInPort } from '../../integrations/ports'
import type { Messages } from '../messages'
import { isoTime } from '../time'
import { addNewcomer, giveLogin, welcome } from './joining'
import { hasRoom, lockCircle, takePlace } from './places'
import type { CircleLimits } from './places'
import { replace } from './replacing'

export interface InvitationsNeeds {
  db: DatabasePort
  signIn: SignInPort
  messages: Pick<Messages, 'invitation' | 'sendsEmail'>
  webOrigin: string
  linkSecret: string
  /** Part of the same transaction, so an invitation and its email can't exist without each other. */
  noteInvited: (tx: DatabasePort, invitationId: string) => Promise<void>
  /** Starts work on what has just been saved. Nobody waits for it. */
  wake: () => void
  limits: CircleLimits
  /** Whether the account behind a login has closed, and the login itself is still to go. */
  isClosing: (loginId: string) => Promise<boolean>
}

type NoEntry = 'link_unusable' | 'circle_full'
export type Joined = { person: Person; token: string } | NoEntry | 'email_taken' | 'invalid_request'

export interface JoinWith {
  loginId: string
  /** Saved together with them, or nobody joins. */
  alsoSave: (tx: DatabasePort, personId: PersonId) => Promise<void>
}

interface LoginToJoinWith extends SignedIn {
  /** Made by this very join, so it is ours to undo. */
  isNew: boolean
}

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

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

export function createInvitations(needs: InvitationsNeeds) {
  const { db, signIn, messages, webOrigin, linkSecret, limits, isClosing, noteInvited, wake } = needs

  /** Made anew each time from our secret, so an email that is tried again has the same link, which is never stored. */
  const tokenOf = (invitationId: string) => signedWith(linkSecret, `invitation/${invitationId}`)
  // After "#", so browsers keep the token out of requests, logs and referrers.
  const linkTo = async (invitationId: string) => `${webOrigin}/join#${await tokenOf(invitationId)}`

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

  /**
   * The circle filled up while they were joining, or somebody else used the link first. A login left behind would stand
   * in the way next time.
   */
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

  /** The link is good, and there is still a place. */
  async function look(token: string): Promise<Invitation | NoEntry> {
    const invitation = await findOpen(db, await hashToken(token))
    if (!invitation) return 'link_unusable'
    return (await fits(db, invitation)) ? invitation : 'circle_full'
  }

  /** Everything they already told stays theirs. */
  async function joinAs(token: string, { loginId, alsoSave }: JoinWith): Promise<Person | NoEntry> {
    const hash = await hashToken(token)
    const invitation = await findOpen(db, hash)
    if (!invitation) return 'link_unusable'
    return db.transaction(async (tx) => {
      await lockCircle(tx, invitation.circleId)
      const mine = await claim(tx, hash)
      if (typeof mine === 'string') return mine
      const person = await (mine.personId === null ? addNewcomer(tx, mine, loginId) : giveLogin(tx, mine, loginId))
      await alsoSave(tx, person.id)
      return person
    })
  }

  return {
    look,
    joinAs,

    /** A new invitation replaces the last. More may be invited than fit, but nobody new once the circle is full. */
    async invite(inviter: PersonId, { circleId, email, who }: Input<'invite'>): Promise<Invited | Refused> {
      const id = crypto.randomUUID()
      const hash = await hashToken(await tokenOf(id))
      const to = email?.toLowerCase() ?? null
      const personId = who.kind === 'already_here' ? who.personId : null
      const newcomer = who.kind === 'new' ? who : null

      const refused = await db.transaction(async (tx) => {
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
          `insert into invitation
             (id, circle_id, person_id, invited_by, email, token_hash, expires_at, name, call_name, language)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            id,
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
        if (to !== null) await noteInvited(tx, id)
        return null
      })
      if (refused) return refused
      if (to === null || !messages.sendsEmail) return { linkUrl: await linkTo(id) }
      wake()
      return { linkUrl: null }
    },

    /** By email. One that was replaced, answered or has ended since is not sent any more. */
    async tell(id: string): Promise<void> {
      const [open] = await db.query<Invitation>(openWhere('invitation.id = $1'), [id])
      if (!open?.email) return
      const { email: to, name, inviterName: invitedBy, circleName } = open
      await messages.invitation({ id, to, name, invitedBy, circleName, linkUrl: await linkTo(id) })
    },

    /** Only looks. Null when it is no longer good. */
    async see({ token }: Input<'seeInvitation'>): Promise<Output<'seeInvitation'> | null> {
      const invitation = await findOpen(db, await hashToken(token))
      return invitation && { ...invitation, invitedBy: invitation.inviterName, needsEmail: invitation.email === null }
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

    /** For someone without an account. They say their email only when the invitation doesn't. */
    async join({ token, email, password }: Input<'join'>): Promise<Joined> {
      const invitation = await look(token)
      if (typeof invitation === 'string') return invitation
      const theirs = invitation.email ?? email
      if (theirs === undefined || (invitation.email !== null && email !== undefined)) return 'invalid_request'
      const login = await loginToJoinWith(theirs, password)
      if (!login) return 'email_taken'

      const person = await joinAs(token, { loginId: login.loginId, alsoSave: () => Promise.resolve() })
      if (typeof person !== 'string') return { person, token: login.sessionToken }
      await undoLogin(login)
      return person
    },

    /** For someone signed in. One that came by email is no good to an account with another email. */
    async accept(personId: PersonId, { token }: Input<'acceptInvitation'>): Promise<'accepted' | NoEntry> {
      const hash = await hashToken(token)
      const invitation = await findOpen(db, hash)
      if (!invitation || !(await mayBeFor(personId, invitation.email))) return 'link_unusable'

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
        if (mine.personId === null) return 'accepted'
        await takePlace(tx, { ...mine, personId })
        await replace(tx, mine.circleId, mine.personId, personId)
        return 'accepted'
      })
    },
  }

  /** Whoever has the link can read that email. An account without one of its own says nothing against that. */
  async function mayBeFor(personId: PersonId, invited: string | null): Promise<boolean> {
    if (invited === null) return true
    const theirs = await emailOf(personId)
    return theirs === null || theirs === invited
  }

  async function emailOf(personId: PersonId): Promise<string | null> {
    const [person] = await db.query<{ loginId: string }>('select login_id as "loginId" from person where id = $1', [
      personId,
    ])
    if (!person) throw new Error('A signed-in person disappeared')
    return (await signIn.emailOf(person.loginId))?.toLowerCase() ?? null
  }
}

interface Invited {
  /** For whoever invited them to pass on, once. Null when an email carries it. */
  linkUrl: string | null
}
type Refused = 'not_found' | 'invalid_request' | 'circle_full'
export type Invitations = ReturnType<typeof createInvitations>

const openWhere = (which: string) => `
  select invitation.id, invitation.circle_id as "circleId", circle.name as "circleName",
         invitation.invited_by as "invitedBy", inviter.name as "inviterName", invitation.email,
         invitation.person_id as "personId", coalesce(person.name, invitation.name) as name,
         invitation.call_name as "callName", coalesce(person.language, invitation.language) as language,
         ${isoTime('invitation.expires_at')} as "expiresAt"
    from invitation
    join circle on circle.id = invitation.circle_id
    join person inviter on inviter.id = invitation.invited_by
    left join person on person.id = invitation.person_id
   where ${which} and invitation.expires_at > now()
     and invitation.joined_at is null and invitation.declined_at is null
     and (invitation.person_id is null or (person.login_id is null and exists (
           select 1 from circle_member member
            where member.circle_id = circle.id and member.person_id = person.id and member.removed_at is null)))`

const OPEN = openWhere('invitation.token_hash = $1')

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
