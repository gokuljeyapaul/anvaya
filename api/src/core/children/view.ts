import type { ChildId, Input, Output, PersonId } from '@anvaya/shared'
import type { ChildCaller } from '../../access/can'
import { hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import type { Passkeys } from '../passkeys'
import { lengthOf, SECONDS_LEFT } from './view-time'

export interface ViewNeeds {
  db: DatabasePort
  waysIn: Pick<Passkeys['waysIn'], 'see' | 'startLeavingChildView' | 'proveToLeaveChildView'>
}

type Taken = 'child_view_open' | 'sign_in_required'

/**
 * A phone in a child's hand. The server keeps it so, because a page can be reloaded and an address typed: every request
 * is told apart by `identity.identify`.
 */
export function createChildView({ db, waysIn }: ViewNeeds) {
  /** The one row a session can have decides: whoever writes it first wins, and the other finds it here. */
  async function whoTook(sessionHash: string): Promise<{ childId: ChildId | null } | null> {
    const [row] = await db.query<{ childId: ChildId | null }>(
      'select child_id as "childId" from child_view where session_hash = $1',
      [sessionHash],
    )
    return row ?? null
  }

  return {
    /**
     * Another session takes the place of this one. From now on it is over, so no view can be opened with it, not even
     * by a request that is on its way. Or it says why not: it is a child's view by now, or has been replaced already.
     */
    async replace(personId: PersonId, sessionToken: string): Promise<'replaced' | Taken> {
      const sessionHash = await hashToken(sessionToken)
      const replaced = await db.query(
        `insert into child_view (session_hash, guardian_id)
         select $1, id from person where id = $2 and login_id is not null for key share
         on conflict (session_hash) do nothing returning 1`,
        [sessionHash, personId],
      )
      if (replaced.length > 0) return 'replaced'
      return (await whoTook(sessionHash))?.childId ? 'child_view_open' : 'sign_in_required'
    },

    /**
     * How long it lasts is decided by whoever comes first, so pressing twice never makes it longer.
     * Someone with only Google has nothing to prove themselves with here, so they could never get out.
     */
    async open(
      guardianId: PersonId,
      { childId, timeLimit }: Input<'openChildView'>,
      sessionToken: string,
    ): Promise<'opened' | 'way_in_needed' | 'not_found' | Taken> {
      const { passkeys, hasPassword } = await waysIn.see(guardianId)
      if (!hasPassword && passkeys.length === 0) return 'way_in_needed'
      const sessionHash = await hashToken(sessionToken)
      // It holds the circle first, so whoever is closing that or the account is waited for, and never the other way round.
      const opened = await db.query(
        `with home as (select id from circle where id = (select circle_id from child where id = $2) for key share),
              adult as (select person.id from person where id = $3 and (select count(*) from home) >= 0 for key share),
              theirs as (select child.id, person_id from adult join guardian on person_id = adult.id and agreed_at is not null
                           join child on child.id = child_id where child.id = $2 for key share of child, guardian),
              given as (insert into child_view (session_hash, guardian_id, child_id, ends_at)
                        select $1, person_id, id, now() + ${lengthOf('$4::text')} from theirs
                        on conflict (session_hash) do nothing returning guardian_id, child_id),
              chosen as (update guardian set time_limit = $4::text from given
                          where person_id = given.guardian_id and guardian.child_id = given.child_id and $4::text is not null)
         select 1 from given`,
        [sessionHash, childId, guardianId, timeLimit ?? null],
      )
      if (opened.length > 0) return 'opened'
      const taken = await whoTook(sessionHash)
      if (!taken) return 'not_found'
      if (taken.childId === null) return 'sign_in_required'
      // Pressed twice.
      return taken.childId === childId ? 'opened' : 'child_view_open'
    },

    /** Null when the profile has just gone. */
    async see(childId: ChildId, sessionToken: string): Promise<Output<'seeChildView'> | null> {
      const [seen] = await db.query<{ name: string; secondsLeft: number | null; isEnded: boolean }>(
        `select name, ${SECONDS_LEFT} as "secondsLeft", child_view.ended_at is not null as "isEnded"
           from child join child_view on child_id = child.id where child.id = $1 and session_hash = $2`,
        [childId, await hashToken(sessionToken)],
      )
      if (!seen) return null
      const { name, secondsLeft, isEnded } = seen
      return { name, ...(secondsLeft !== null && { secondsLeft }), ...(isEnded && { endedByParent: true }) }
    },

    startLeaving: ({ guardianId }: ChildCaller) => waysIn.startLeavingChildView(guardianId),

    async leave(
      { guardianId }: ChildCaller,
      sessionToken: string,
      input: Input<'leaveChildView'>,
      address: string,
    ): Promise<'left' | 'wrong_credentials' | 'too_many_tries'> {
      const proved = await waysIn.proveToLeaveChildView(guardianId, input, address)
      if (proved !== 'proved') return proved
      await db.query('delete from child_view where session_hash = $1', [await hashToken(sessionToken)])
      return 'left'
    },
  }
}
