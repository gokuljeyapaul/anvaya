import type { Named, PersonId } from '@anvaya/shared'
import { startAnew, tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { shareACircle } from './reports'

/** Whoever is blocked is never told. What it hides is said where everything else about seeing is: access/safe.ts. */
export function createBlocks(db: DatabasePort) {
  return {
    /** False for anybody they don't share a circle with. Doing it again changes nothing. */
    async block(by: PersonId, person: PersonId): Promise<boolean> {
      if (!(await shareACircle(db, by, person))) return false
      await db.transaction(async (tx) => {
        await tx.query('insert into block (by_id, person_id) values ($1, $2) on conflict do nothing', [by, person])
        await startAnew(tx, [by])
      })
      return true
    },
    unblock: async (by: PersonId, person: PersonId): Promise<void> => {
      await db.transaction(async (tx) => {
        await tx.query('delete from block where by_id = $1 and person_id = $2', [by, person])
        await tellNew(tx, [by])
      })
    },
    /** The last one first. Somebody whose account has closed can do nothing any more. */
    of: (by: PersonId) =>
      db.query<Named>(
        `select person.id as "personId", person.name from block join person on person.id = block.person_id
          where block.by_id = $1 and person.name is not null order by blocked_at desc, person.id`,
        [by],
      ),
  }
}
