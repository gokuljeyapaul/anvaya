import type { DatabasePort } from '../../integrations/ports'
import { CANT_BE_OPENED, REPORTED } from './rules'
import type { Verdict } from './rules'

/**
 * Files that people reported as sexual with a child, or that an order is about, by fingerprint. They are closed wherever
 * they come up again, for as long as one of the cases they are in isn't let through. Owns: closed_file.
 */
export function createClosedFiles(db: DatabasePort) {
  return {
    /** What is said of it then, without anybody looking. */
    async find(print: string): Promise<Verdict | null> {
      const [found] = await db.query<{ isOfAChild: boolean }>(
        'select bool_or(is_of_a_child) as "isOfAChild" from closed_file where print = $1 having count(*) > 0',
        [print],
      )
      if (!found) return null
      return found.isOfAChild ? REPORTED : CANT_BE_OPENED
    },
    /** Unless somebody has let the case through meanwhile. */
    async add(print: string, caseId: string): Promise<void> {
      await db.query(
        `insert into closed_file (print, case_id, is_of_a_child)
         select $1, id, why = 'child' from admin_case where id = $2 and not stays_open
         on conflict (print, case_id) do update set is_of_a_child = excluded.is_of_a_child`,
        [print, caseId],
      )
    },
    /** The case came from a copy of one of these. */
    async join(print: string, caseId: string): Promise<void> {
      if (await this.find(print)) await this.add(print, caseId)
    },
  }
}

/** Only what this case closed. Part of deciding about it. */
export async function openEverywhere(tx: DatabasePort, caseId: string): Promise<void> {
  await tx.query('delete from closed_file where case_id = $1', [caseId])
}
