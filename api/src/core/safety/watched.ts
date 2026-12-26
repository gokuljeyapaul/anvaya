import type { CircleId, PersonId } from '@anvaya/shared'
import { peopleAround, peopleIn, peopleWhoSee, whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import type { Which } from './things'

/** Whatever a check or a report does to something, the open screens of whoever saw it, or can now, hear of it. */
export function watched<T>(tx: DatabasePort, { kind, id }: Which, now: Date, change: () => Promise<T>): Promise<T> {
  if (kind === 'letter') return whileWatched(tx, [{ kind, id, now }], change)
  if (kind === 'post' || kind === 'memory' || kind === 'turn') return whileWatched(tx, [{ kind, id }], change)
  // A name stands on too much to list: `closeName` says so itself, and nobody sees somebody else's invitation.
  return change()
}

/** Everybody in the one circle where this is said. */
async function peopleBeside(tx: DatabasePort, tagId: string): Promise<PersonId[]> {
  const where = await tx.query<{ id: CircleId }>('select circle_id as id from tag where id = $1', [tagId])
  return peopleIn(
    tx,
    where.map(({ id }) => id),
  )
}

/** Everybody who reads this name or title somewhere. */
export function readersOf(tx: DatabasePort, { kind, id }: Which): Promise<PersonId[]> {
  if (kind === 'thread') return peopleWhoSee(tx, [{ kind, id }])
  if (kind === 'tag') return peopleBeside(tx, id)
  return kind === 'circle' ? peopleIn(tx, [id as CircleId]) : peopleAround(tx, id)
}
