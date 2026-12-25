import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/**
 * Whoever comes in is checked first and gets their session a moment later. When a way in is replaced or removed in
 * between, that session must not open. So each change gets a number, higher than all before, and coming in remembers the
 * number it began with.
 */

/** The number of the last change there was, anybody's. Read it before a password is checked. */
export async function lastChange(db: DatabasePort): Promise<number> {
  const [change] = await db.query<{ number: number }>(
    'select case when is_called then last_value::int else 0 end as number from ways_in_change',
  )
  return change?.number ?? 0
}

/** Together with the change itself. Sessions have to be ended after that is saved, never before. */
export async function noteChange(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query(`update person set ways_in_changed = nextval('ways_in_change') where id = $1`, [personId])
}
