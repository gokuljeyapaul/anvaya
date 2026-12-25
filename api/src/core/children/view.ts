import type { ChildId, ChildStoryCard, Input, Output, PersonId } from '@anvaya/shared'
import type { ChildCaller } from '../../access/can'
import { hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import type { Passkeys } from '../passkeys'

export interface ViewNeeds {
  db: DatabasePort
  waysIn: Pick<Passkeys['waysIn'], 'see' | 'startLeavingChildView' | 'proveToLeaveChildView'>
  openOnes: (childId: ChildId) => Promise<ChildStoryCard[]>
}

/** A phone in a child's hand. The server keeps it so, because a page can be reloaded and an address typed. */
export function createChildView({ db, waysIn, openOnes }: ViewNeeds) {
  return {
    /** Null when this phone is in nobody's hand but its owner's. `over` once the profile has gone. */
    async on(sessionToken: string): Promise<ChildCaller | 'over' | null> {
      const [view] = await db.query<{ childId: ChildId | null; guardianId: PersonId | null }>(
        `select child.id as "childId", child.guardian_id as "guardianId"
           from child_view left join child on child.id = child_view.child_id where session_hash = $1`,
        [await hashToken(sessionToken)],
      )
      if (!view) return null
      const { childId, guardianId } = view
      return childId && guardianId ? { kind: 'child', childId, guardianId } : 'over'
    },

    /** Someone with only Google has nothing to prove themselves with here, so they could never get out. */
    async open(
      guardianId: PersonId,
      childId: ChildId,
      sessionToken: string,
    ): Promise<'opened' | 'way_in_needed' | 'not_found'> {
      const { passkeys, hasPassword } = await waysIn.see(guardianId)
      if (!hasPassword && passkeys.length === 0) return 'way_in_needed'
      const opened = await db.query(
        `insert into child_view (session_hash, child_id) select $1, id from child where id = $2 for key share
         on conflict (session_hash) do update set child_id = excluded.child_id returning 1`,
        [await hashToken(sessionToken), childId],
      )
      return opened.length === 0 ? 'not_found' : 'opened'
    },

    /** Null when the profile has just gone. */
    async see({ childId }: ChildCaller): Promise<Output<'seeChildView'> | null> {
      const [child] = await db.query<{ name: string }>('select name from child where id = $1', [childId])
      return child ? { name: child.name, stories: await openOnes(childId) } : null
    },

    startLeaving: ({ guardianId }: ChildCaller) => waysIn.startLeavingChildView(guardianId),

    async leave(
      { guardianId }: ChildCaller,
      sessionToken: string,
      input: Input<'leaveChildView'>,
    ): Promise<'left' | 'wrong_credentials' | 'too_many_tries'> {
      const proved = await waysIn.proveToLeaveChildView(guardianId, input)
      if (proved !== 'proved') return proved
      await db.query('delete from child_view where session_hash = $1', [await hashToken(sessionToken)])
      return 'left'
    },
  }
}
