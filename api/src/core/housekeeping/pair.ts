import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { PlainError } from '../plain-error'

/** Where the storage says which database it belongs to. It is no family's file, and never lost. */
export const PAIR = 'about/pair'

interface Both {
  db: DatabasePort
  files: Pick<FilesPort, 'size' | 'read' | 'write'>
}
/** What each of them holds: an id, and how many clean-ups there have been. */
interface Half {
  id: string
  runs: number
}

export interface Pair extends Half {
  /** The storage has seen a clean-up that this database knows nothing of, so it was put back from a backup. */
  isBehind: boolean
}

/**
 * With the wrong database beside a storage, every file a family has would look lost. So both keep the same made-up id,
 * and nothing is removed while only one has it, or they differ. `mayMake` is for a pair that has none yet, and without
 * it that is null. Owns: storage_pair.
 */
export async function checkTheyBelongTogether({ db, files }: Both, mayMake: boolean): Promise<Pair | null> {
  return db.transaction(async (tx) => {
    // Two at once would otherwise see what the other is just making.
    await tx.query('lock table storage_pair in share row exclusive mode')
    const [ours = null] = await tx.query<Half>('select id::text, runs from storage_pair')
    const theirs = await inStorage(files)
    if (ours === null && theirs === null) return mayMake ? make(tx, files) : null
    if (ours === null || ours.id !== theirs?.id) {
      throw new PlainError('This database and this storage do not belong together. So nothing was removed.')
    }
    return { id: ours.id, runs: Math.max(ours.runs, theirs.runs), isBehind: ours.runs < theirs.runs }
  })
}

/** The database is first. If the storage then can't be told, it has the lower number, and that stops nothing. */
export async function countCleanUp({ db, files }: Both, { id, runs }: Pair): Promise<void> {
  await db.query('update storage_pair set runs = greatest(runs, $1)', [runs + 1])
  await tell(files, { id, runs: runs + 1 })
}

async function make(tx: DatabasePort, files: Both['files']): Promise<Pair> {
  const [made] = await tx.query<Half>('insert into storage_pair default values returning id::text, runs')
  if (!made) throw new Error('An insert returned nothing')
  await tell(files, made)
  return { ...made, isBehind: false }
}

async function inStorage(files: Both['files']): Promise<Half | null> {
  if ((await files.size(PAIR)) === null) return null
  const [id = '', runs] = (await new Response(await files.read(PAIR)).text()).split(' ')
  return { id, runs: Number(runs ?? 0) }
}

async function tell(files: Both['files'], { id, runs }: Half): Promise<void> {
  const content = await new Blob([`${id} ${String(runs)}`]).arrayBuffer()
  await files.write({ path: PAIR, content, contentType: 'text/plain' })
}
