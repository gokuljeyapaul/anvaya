import type { DatabasePort, FilesPort } from '../../integrations/ports'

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
      try {
        const listed = await db.query<{ path: string }>('select path from file_to_delete order by created_at, path')
        for (const { path } of listed) {
          await files.remove([path])
          await db.query('delete from file_to_delete where path = $1', [path])
        }
      } catch (error) {
        // The original error may name the file, and so its owner.
        report(new Error(`A deleted file could not be removed yet: ${error instanceof Error ? error.name : 'unknown'}`))
      }
    },
  }
}
