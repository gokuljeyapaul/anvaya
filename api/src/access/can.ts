import { CircleId, ThreadId, TurnId } from '@anvaya/shared'
import type { Action, PersonId, ThingKind } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

export interface MemberCaller {
  kind: 'member'
  personId: PersonId
}

/** Holds a private question link. This is not a sign-in. */
export interface LinkCaller {
  kind: 'link'
  linkId: string
  personId: PersonId
  threadId: ThreadId
  /** A story has already arrived through this link. */
  used: boolean
}

export type Caller = MemberCaller | LinkCaller | { kind: 'stranger' }

export interface Thing {
  kind: ThingKind
  id: string
}

export type Can = (caller: Caller, action: Action, thing: Thing) => Promise<boolean>

type Rule = (db: DatabasePort, personId: PersonId, thingId: string) => Promise<boolean>

const notBuiltYet: Rule = () => Promise.resolve(false)

/** One rule for every action. Adding an action without a rule does not compile. */
const RULES: Record<Action, Rule> = {
  see_circle: isInCircle,
  ask: isInCircle,
  cancel_link: isAsker,
  // Widens to the whole circle once Arjun confirms who is speaking (check 5.1).
  hear: isAsker,
  reply: notBuiltYet,
  confirm_speaker: notBuiltYet,
  keep_word: notBuiltYet,
  direct_show: notBuiltYet,
  invite: notBuiltYet,
  remove_member: notBuiltYet,
  delete: notBuiltYet,
}

/** The only privacy check. */
export function createCan(db: DatabasePort): Can {
  return async (caller, action, thing) => caller.kind === 'member' && RULES[action](db, caller.personId, thing.id)
}

async function isInCircle(db: DatabasePort, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
    [circleId, personId],
  )
  return rows.length > 0
}

/** True for a thread or any turn in it. Someone who has left the circle no longer counts. */
async function isAsker(db: DatabasePort, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from thread
       join circle_member member on member.circle_id = thread.circle_id and member.person_id = thread.asked_by
      where (thread.id = $1 or thread.id = (select thread_id from turn where id = $1))
        and thread.asked_by = $2 and member.removed_at is null`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}
