import { CircleId } from '@anvaya/shared'
import type { Action, PersonId, ThingKind, ThreadId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

export interface MemberCaller {
  kind: 'member'
  personId: PersonId
}

/** Holds a private question link. This is not a sign-in. */
export interface LinkCaller {
  kind: 'link'
  personId: PersonId
  threadId: ThreadId
}

export type Caller = MemberCaller | LinkCaller | { kind: 'stranger' }

export interface Thing {
  kind: ThingKind
  id: string
}

export type Can = (caller: Caller, action: Action, thing: Thing) => Promise<boolean>

/** The only privacy check. Anything without a rule here is refused. */
export function createCan(db: DatabasePort): Can {
  return async (caller, action, thing) => {
    if (caller.kind !== 'member') return false
    if (action === 'see_circle') return isInCircle(db, caller.personId, thing.id)
    return false
  }
}

async function isInCircle(db: DatabasePort, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
    [circleId, personId],
  )
  return rows.length > 0
}
