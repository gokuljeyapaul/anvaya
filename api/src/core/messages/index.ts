import type { LetterId, TurnId } from '@anvaya/shared'
import { isTalking, mayHear } from '../../access/hearing'
import type { DatabasePort, EmailPort, SignInPort } from '../../integrations/ports'

export interface MessagesNeeds {
  db: DatabasePort
  /** Null when nobody sends any. Then every message here is forgotten, never kept for later. */
  email: EmailPort | null
  signIn: Pick<SignInPort, 'emailOf'>
  webOrigin: string
}

export interface InvitationMessage {
  id: string
  to: string
  name: string
  invitedBy: string
  circleName: string
  linkUrl: string
}

export interface LetterMessage {
  deliveryId: string
  loginId: string
  from: string
  letterId: LetterId
}

/**
 * Emails. Each is sent for an event, so it is tried again when it fails. Its key comes from what it is about, so trying
 * again never sends it twice. Owns no tables.
 */
export function createMessages({ db, email, signIn, webOrigin }: MessagesNeeds) {
  return {
    sendsEmail: email !== null,

    async invitation({ id, to, name, linkUrl, ...names }: InvitationMessage): Promise<void> {
      const [invitedBy, circleName] = [plain(names.invitedBy), plain(names.circleName)]
      await email?.send({
        key: `invited/${id}`,
        to,
        subject: `${invitedBy} invited you to ${circleName}`,
        text: `Hello ${plain(name)},\n\n${invitedBy} would like you to join ${circleName} on Anvaya.\n\n${linkUrl}\n\nThis link works once, for 7 days. If you'd rather not, you can ignore it.`,
      })
    },

    /** Not everybody has an email. */
    async letterLanded({ deliveryId, loginId, letterId, ...names }: LetterMessage): Promise<void> {
      const to = email && (await signIn.emailOf(loginId))
      if (!to) return
      const from = plain(names.from)
      await email.send({
        key: `letter_landed/${deliveryId}`,
        to,
        subject: `A letter from ${from} has come`,
        text: `A letter from ${from} is waiting for you on Anvaya.\n\n${webOrigin}/letters/${letterId}`,
      })
    },

    /** For an admin. It says nothing about what it is. `isLast` when more of the same comes without a message. */
    async caseWaits({ key, loginId, isLast }: { key: string; loginId: string; isLast: boolean }): Promise<void> {
      const to = email && (await signIn.emailOf(loginId))
      if (!to) return
      await email.send({
        key: `case_waits/${key}`,
        to,
        subject: isLast ? 'More waits for you' : 'Something waits for you',
        text: `${isLast ? 'More is waiting for you, and there may be still more today without a message.' : 'Something waits for you to look at it on Anvaya.'}\n\n${webOrigin}/admin`,
      })
    },

    /** Whether anybody can be told about it. */
    hasSomebodyToTell: async (tx: DatabasePort, turnId: TurnId) => (await otherOf(tx, turnId)) !== null,

    /** Tells the other person in a thread that something is waiting. */
    async somethingLeft(turnId: TurnId): Promise<void> {
      if (email === null) return
      const other = await otherOf(db, turnId)
      const to = other && (await signIn.emailOf(other.loginId))
      if (!to) return
      const from = plain(other.from)
      await email.send({
        key: `something_left/${turnId}`,
        to,
        subject: `${from} left you something`,
        text: `${from} left you something on Anvaya.\n\n${webOrigin}/threads/${other.threadId}`,
      })
    },
  }
}

const NOTHING_TO_SEE = '\u200B'

/**
 * Somebody chose it, and email programs make a link out of whatever looks like an address. Something that nobody sees
 * keeps the parts of one apart.
 */
const plain = (name: string) =>
  name.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/([.:/@])(?=\S)/g, `$1${NOTHING_TO_SEE}`)

export type Messages = ReturnType<typeof createMessages>

interface Other {
  loginId: string
  from: string
  threadId: string
}

/**
 * The other person in a turn's thread, and what they call its author. Null for someone who hasn't joined, or who may not
 * know of it yet, and on somebody's own side of what they asked themselves.
 */
async function otherOf(db: DatabasePort, turnId: TurnId): Promise<Other | null> {
  const [other] = await db.query<Other>(
    `select other.login_id as "loginId", coalesce(called.name, author.name) as "from", thread.id as "threadId"
       from turn
       join thread on thread.id = turn.thread_id
       join person author on author.id = turn.author_id
       join person other
         on other.id = case when thread.asked_by = author.id then thread.teller_id else thread.asked_by end
       join circle_member member
         on member.circle_id = thread.circle_id and member.person_id = other.id and member.removed_at is null
       left join call_name called on called.circle_id = thread.circle_id
        and called.caller_id = other.id and called.person_id = author.id
      where turn.id = $1 and other.id <> author.id and other.login_id is not null and ${isTalking('other.id')} and ${mayHear('other.id')}`,
    [turnId],
  )
  return other ?? null
}
