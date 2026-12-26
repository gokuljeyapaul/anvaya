import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { isKeptForThePolice, waitsForALook } from '../safety/child-case'
import { kindOf, PlainError } from '../plain-error'

/** Together, because Cloudflare lets each run of ours ask others only a few times. */
const AT_ONCE = 1000

export interface TrashNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'remove'>
  report: (error: unknown) => void
}

interface Listed {
  path: string
  listedAt: string
}

export interface Trash {
  /**
   * Part of the caller's transaction, so a file is never forgotten once its turn is gone. `notBefore` is for how long it
   * stays, as Postgres writes that.
   */
  add: (tx: DatabasePort, paths: readonly string[], notBefore?: string) => Promise<void>
  /** Removes every listed file. What storage refuses stays listed for next time. Never throws. */
  empty: () => Promise<void>
}

/** Files waiting to be deleted. Owns: file_to_delete. */
export function createTrash({ db, files, report }: TrashNeeds): Trash {
  return {
    async add(tx, paths, notBefore = '0') {
      for (const path of paths) {
        // Listing it again makes it new. A file written while the old one was being removed would otherwise stay.
        await tx.query(
          `insert into file_to_delete (path, created_at) select $1, clock_timestamp() + $2::interval where not ${isKeptForThePolice('$1')}
           on conflict (path) do update set created_at = excluded.created_at`,
          [path, notBefore],
        )
      }
    },
    async empty() {
      const failed: unknown[] = []
      const listed = await db
        .query<Listed>(
          `select path, created_at::text as "listedAt" from file_to_delete
            where created_at <= clock_timestamp() and not ${waitsForALook('path')}
            order by file_to_delete.created_at, path`,
        )
        .catch((error: unknown) => {
          failed.push(error)
          return []
        })
      const remove = async (some: Listed[]) => {
        await files.remove(some.map(({ path }) => path))
        // Few rows at a time, so that nobody waits for this.
        for (const { path, listedAt } of some) {
          await db.query('delete from file_to_delete where path = $1 and created_at = $2::timestamptz', [
            path,
            listedAt,
          ])
        }
      }
      for (let i = 0; i < listed.length; i += AT_ONCE) {
        const some = listed.slice(i, i + AT_ONCE)
        const isDone = await remove(some).then(
          () => true,
          () => false,
        )
        // One at a time, so that one which can't be removed doesn't keep the others.
        if (!isDone) for (const one of some) await remove([one]).catch((error: unknown) => failed.push(error))
      }
      if (failed.length === 0) return
      // The original errors may name the files, and so their owners.
      report(
        new PlainError(`Deleted files could not be removed yet, ${String(failed.length)} times: ${kindOf(failed[0])}`),
      )
    },
  }
}
