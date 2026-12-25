import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { PlainError } from '../plain-error'

/** Where the storage says which database it belongs to. It is no family's file, and never lost. */
export const PAIR = 'about/pair'

interface Pair {
  db: DatabasePort
  files: Pick<FilesPort, 'size' | 'read' | 'write'>
}

/**
 * With the wrong database beside a storage, every file a family has would look lost. So both keep the same made-up id,
 * and nothing is removed while only one has it, or they differ. `mayMake` is for a pair that has none yet.
 * Owns: storage_pair.
 */
export async function checkTheyBelongTogether({ db, files }: Pair, mayMake: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    // Two at once would otherwise see what the other is just making.
    await tx.query('lock table storage_pair in share row exclusive mode')
    const [ours] = await tx.query<{ id: string }>('select id::text from storage_pair')
    const theirs = (await files.size(PAIR)) === null ? null : await new Response(await files.read(PAIR)).text()
    if (!ours && theirs === null) {
      if (mayMake) await make(tx)
    } else if (ours?.id !== theirs) {
      throw new PlainError('This database and this storage do not belong together. So nothing was removed.')
    }
  })

  async function make(tx: DatabasePort): Promise<void> {
    const [made] = await tx.query<{ id: string }>('insert into storage_pair default values returning id::text')
    if (!made) throw new Error('An insert returned nothing')
    const content = await new Blob([made.id]).arrayBuffer()
    await files.write({ path: PAIR, content, contentType: 'text/plain' })
  }
}
