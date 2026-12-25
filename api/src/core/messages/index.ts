import type { LetterId, PersonId, ThreadId } from '@anvaya/shared'
import { isTalking } from '../../access/hearing'
import type { DatabasePort, EmailPort, SignInPort } from '../../integrations/ports'

export interface MessagesNeeds {
  db: DatabasePort
  /** Null when nobody sends any. Then every message here is forgotten, never kept for later. */
  email: EmailPort | null
  signIn: Pick<SignInPort, 'emailOf'>
  webOrigin: string
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
}

export interface InvitationMessage {
  to: string
  name: string
  invitedBy: string
  circleName: string
  linkUrl: string
}

export interface LetterMessage {
  loginId: string
  from: string
  letterId: LetterId
}

/** Emails. Sent in the background, so a slow or broken mail service never loses a story. Owns no tables. */
export function createMessages({ db, email, signIn, webOrigin, report, background }: MessagesNeeds) {
  const send = (work: () => Promise<void>) => {
    background(
      work().catch((error: unknown) => {
        // The original error may name an address, so only its kind is reported.
        report(new Error(`An email was not sent: ${error instanceof Error ? error.name : 'unknown'}`))
      }),
    )
  }

  return {
    sendsEmail: email !== null,

    invitation({ to, name, invitedBy, circleName, linkUrl }: InvitationMessage): void {
      send(async () =>
        email?.send({
          to,
          subject: `${invitedBy} invited you to ${circleName}`,
          text: `Hello ${name},\n\n${invitedBy} would like you to join ${circleName} on Anvaya.\n\n${linkUrl}\n\nThis link works once, for 7 days. If you'd rather not, you can ignore it.`,
        }),
      )
    },

    /** Sent for an event, so it is waited for, and tried again if it fails. Not everybody has an email. */
    async letterLanded({ loginId, from, letterId }: LetterMessage): Promise<void> {
      const to = email && (await signIn.emailOf(loginId))
      if (!to) return
      await email.send({
        to,
        subject: `A letter from ${from} has come`,
        text: `A letter from ${from} is waiting for you on Anvaya.\n\n${webOrigin}/letters/${letterId}`,
      })
    },

    /**
     * Tells the other person in a thread that something is waiting, unless they may not know it yet. Someone who hasn't
     * joined has no address, and nor have some who did.
     */
    somethingWaiting(threadId: ThreadId, from: PersonId): void {
      if (email === null) return
      send(async () => {
        const [other] = await db.query<{ loginId: string; from: string }>(
          `select other.login_id as "loginId", coalesce(called.name, author.name) as "from"
             from thread
             join person author on author.id = $2
             join person other
               on other.id = case when thread.asked_by = $2 then thread.teller_id else thread.asked_by end
             join circle_member member
               on member.circle_id = thread.circle_id and member.person_id = other.id and member.removed_at is null
             left join call_name called on called.circle_id = thread.circle_id
              and called.caller_id = other.id and called.person_id = author.id
            where thread.id = $1 and other.login_id is not null and ${isTalking('other.id')}`,
          [threadId, from],
        )
        const to = other && (await signIn.emailOf(other.loginId))
        if (!to) return
        await email.send({
          to,
          subject: `${other.from} left you something`,
          text: `${other.from} left you something on Anvaya.\n\n${webOrigin}/threads/${threadId}`,
        })
      })
    },
  }
}

export type Messages = ReturnType<typeof createMessages>
