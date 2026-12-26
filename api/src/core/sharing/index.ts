import type { CircleId, PersonId, Sharing } from '@anvaya/shared'
import { isSignedWith, signedWith } from '../../access/secret-token'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import type { Checking } from '../safety'
import { createWaiting } from './waiting'
import type { Shared, Wait } from './waiting'
import { whyNotShared } from './why-not'
import type { NotShared } from './why-not'
import { hold, readSharing } from './reading'

export { AFTER_THE_WAIT, createWaiting } from './waiting'
export type { Waiting } from './waiting'
export { forgetWaitingOf } from './waiting'
export { waitsOf } from './reading'
export { isAllowedWhereItIs, unshareWhatIsFor } from './for-child'
export { whyNotShared } from './why-not'
export type { NotShared } from './why-not'

export interface SharingNeeds extends Wait {
  db: DatabasePort
  linkSecret: string
  safety: Pick<Checking, 'mark' | 'settled'>
  now: () => Date
}

type InCircle = Shared & { circleId: CircleId }

/**
 * A post or a memory of somebody's in one circle: who would see it, the yes to that, and taking it back.
 * Owns: post_circle, memory_circle.
 */
export function createSharing(needs: SharingNeeds) {
  const { db, linkSecret, safety, now } = needs
  const { shareWith } = createWaiting(needs)

  /** What a yes stands for. Whoever joined or left since, or a child in it, makes it another. */
  const saidOf = (author: PersonId, { kind, id, circleId }: InCircle, found: Omit<Sharing, 'mark'>) => {
    const people = found.people.map(({ personId }) => personId).toSorted()
    return `share/${JSON.stringify([author, kind, id, circleId, people, found.hasChild, found.opensAt !== null])}`
  }

  const read = (on: DatabasePort, author: PersonId, which: InCircle) => readSharing(on, needs, author, which, now())

  return {
    /** Shares nothing. Null for a circle they aren't in. */
    async see(author: PersonId, which: InCircle): Promise<Sharing | null> {
      const found = await read(db, author, which)
      return found && { ...found, mark: await signedWith(linkSecret, saidOf(author, which, found)) }
    },

    /** Sharing it again changes nothing, not even when it arrived. */
    async share(author: PersonId, { mark, ...which }: InCircle & { mark: string }): Promise<Outcome> {
      const { circleId, ...thing } = which
      const shared = await db.transaction<Outcome>(async (tx) => {
        // Joining holds the circle so that nobody else can: either they are in the list, or it is shared before.
        await tx.query('select 1 from circle where id = $1 for share', [circleId])
        const refused = await whyNotShared(tx, author, thing, [circleId])
        if (refused) return refused
        const found = await read(tx, author, which)
        if (!found) return 'invalid_request'
        if (found.isShared) return 'shared'
        if (!(await isSignedWith(linkSecret, saidOf(author, which, found), mark))) return 'look_again'
        await shareWith(tx, thing, [circleId], found.opensAt !== null)
        await safety.mark(tx, thing)
        return 'shared'
      })
      if (shared === 'shared') await safety.settled(thing)
      return shared
    },

    /** Also from a circle its author has left. */
    unshare: ({ circleId, ...thing }: InCircle): Promise<void> =>
      db.transaction(async (tx) => {
        await hold(tx, thing)
        await whileWatched(tx, [thing], () =>
          tx.query(`delete from ${thing.kind}_circle where ${thing.kind}_id = $1 and circle_id = $2`, [
            thing.id,
            circleId,
          ]),
        )
      }),
  }
}

type Outcome = 'shared' | NotShared
export type SharingDoor = ReturnType<typeof createSharing>
