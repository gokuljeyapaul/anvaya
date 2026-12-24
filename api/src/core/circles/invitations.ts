import type { Input, Person, PersonId } from '@anvaya/shared'
import { createSecretToken, hashToken } from '../../access/secret-token'
import type { DatabasePort, SignedIn, SignInPort } from '../../integrations/ports'
import type { Messages } from '../messages'

export interface InvitationsNeeds {
  db: DatabasePort
  signIn: SignInPort
  messages: Pick<Messages, 'invitation'>
  webOrigin: string
}

export type Joined = { person: Person; token: string } | 'link_unusable' | 'email_taken'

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
    /** Invites someone in the circle who has no login yet. A new invitation replaces the last. False for anyone else. */
    async inviteExisting(
      inviter: PersonId,
      { circleId, email, personId }: { circleId: Input<'invite'>['circleId']; email: string; personId: PersonId },
    ): Promise<boolean> {
      const { token, hash } = await createSecretToken()
      const to = email.toLowerCase()
      const invited = await db.transaction(async (tx) => {
        const [found] = await tx.query<{ name: string; invitedBy: string; circleName: string }>(
          `select person.name, inviter.name as "invitedBy", circle.name as "circleName"
             from circle_member member
             join person on person.id = member.person_id
             join circle on circle.id = member.circle_id
             join person inviter on inviter.id = $3
            where member.circle_id = $1 and member.person_id = $2
              and member.removed_at is null and person.login_id is null
              for update of person`,
          [circleId, personId, inviter],
        )
        if (!found) return null
        await tx.query(
          `update invitation set expires_at = now()
            where circle_id = $1 and person_id = $2 and joined_at is null and expires_at > now()`,
          [circleId, personId],
        )
        await tx.query(
          `insert into invitation (circle_id, person_id, invited_by, email, token_hash, expires_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [circleId, personId, inviter, to, hash, new Date(Date.now() + LIFETIME_MS).toISOString()],
        )
        return found
      })
      if (!invited) return false
      // After "#", so browsers keep the token out of requests, logs and referrers.
      messages.invitation({ to, ...invited, linkUrl: `${webOrigin}/join#${token}` })
      return true
    },

    /** Gives a person their login, so everything they already told stays theirs. */
    async join({ token, password }: Input<'join'>): Promise<Joined> {
      const hash = await hashToken(token)
      const [invitation] = await db.query<{ email: string }>(`select invitation.email ${OPEN_INVITATION}`, [hash])
      if (!invitation) return 'link_unusable'

      const login = await loginToJoinWith(invitation.email, password)
      if (!login) return 'email_taken'

      const person = await db.transaction(async (tx) => {
        const [mine] = await tx.query<{ id: string; personId: PersonId }>(
          `select invitation.id, person.id as "personId" ${OPEN_INVITATION} for update of invitation, person`,
          [hash],
        )
        if (!mine) return null
        await tx.query('update invitation set joined_at = now() where id = $1', [mine.id])
        const [joined] = await tx.query<Person>(
          'update person set login_id = $2 where id = $1 returning id, name, language, true as joined',
          [mine.personId, login.loginId],
        )
        return joined ?? null
      })
      return person ? { person, token: login.sessionToken } : 'link_unusable'
    },
  }
}

export type Invitations = ReturnType<typeof createInvitations>

const OPEN_INVITATION = `
  from invitation
  join person on person.id = invitation.person_id
  join circle_member member
    on member.circle_id = invitation.circle_id and member.person_id = person.id
 where invitation.token_hash = $1 and invitation.expires_at > now()
   and invitation.joined_at is null and invitation.declined_at is null
   and person.login_id is null and member.removed_at is null`
