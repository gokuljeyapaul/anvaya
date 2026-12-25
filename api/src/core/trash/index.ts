import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'

/** Together, because Cloudflare lets each run of ours ask others only a few times. */
const AT_ONCE = 1000

export interface TrashNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'remove'>
  report: (error: unknown) => void
}

export interface Trash {
  /** Part of the caller's transaction, so a file is never forgotten once its turn is gone. */
  add: (tx: DatabasePort, paths: readonly string[]) => Promise<void>
  /** Removes every listed file. What storage refuses stays listed for next time. Never throws. */
  empty: () => Promise<void>
}

/** Files waiting to be deleted. Owns: file_to_delete. */
export function createTrash({ db, files, report }: TrashNeeds): Trash {
  return {
    async add(tx, paths) {
      for (const path of paths) {
        await tx.query('insert into file_to_delete (path) values ($1) on conflict (path) do nothing', [path])
      }
    },
    async empty() {
      const failed: unknown[] = []
      const listed = await db
        .query<{ path: string }>('select path from file_to_delete order by created_at, path')
        .catch((error: unknown) => {
          failed.push(error)
          return []
        })
      const remove = async (paths: string[]) => {
        await files.remove(paths)
        // Few rows at a time, so that nobody waits for this.
        for (const path of paths) await db.query('delete from file_to_delete where path = $1', [path])
      }
      for (let i = 0; i < listed.length; i += AT_ONCE) {
        const some = listed.slice(i, i + AT_ONCE).map(({ path }) => path)
        const isDone = await remove(some).then(
          () => true,
          () => false,
        )
        // One at a time, so that one which can't be removed doesn't keep the others.
        if (!isDone) for (const path of some) await remove([path]).catch((error: unknown) => failed.push(error))
      }
      if (failed.length === 0) return
      // The original errors may name the files, and so their owners.
      report(
        new PlainError(`Deleted files could not be removed yet, ${String(failed.length)} times: ${kindOf(failed[0])}`),
      )
    },
  }
}
