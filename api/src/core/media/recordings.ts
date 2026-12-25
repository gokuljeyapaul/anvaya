import type { AudioId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { checkVoice, isReally, Unclean } from './cleaning'
import type { Upload } from './cleaning'
import { openUpload } from './look'
import type { MediaNeeds } from './needs'
import { mostBytes } from './rules'
import type { Refusal } from './rules'
import { isUnused } from './uses'

interface Row {
  status: 'waiting' | 'ready' | 'refused'
  hasArrived: boolean
  contentType: string
  uploadPath: string
  path: string
}
export interface Recording {
  audioId: AudioId
  /** Where it can be heard from, once it is ready. */
  path: string
  bytes: number | null
}

/** Recordings for questions, stories and replies. A wrong one is refused at once, while the phone still has it. */
export function createRecordings({ db, files, trash, limits, background, noteArrival }: MediaNeeds) {
  async function whyRefuse(contentType: string, file: Upload): Promise<Refusal | null> {
    if (file.size > mostBytes(limits, 'voice')) return 'file_too_big'
    if (!(await isReally(contentType, file))) return 'file_type_refused'
    if (contentType !== 'audio/mp4') return null
    try {
      // Found out later, it would be too late to ask someone to tell their story again.
      await checkVoice(file)
      return null
    } catch (error) {
      if (error instanceof Unclean) return 'file_type_refused'
      throw error
    }
  }

  return {
    /** Null when it never arrived. Only looks at the owner's own, so nobody can use another's. */
    async check(owner: PersonId, audioId: AudioId): Promise<Recording | Refusal | null> {
      const [row] = await db.query<Row>(
        `select status, arrived_at is not null as "hasArrived", content_type as "contentType",
                upload_path as "uploadPath", path
           from media where id = $1 and owner_id = $2 and kind = 'voice' and deleted_at is null`,
        [audioId, owner],
      )
      if (!row) return null
      if (row.status === 'refused') return 'file_type_refused'
      const known = { audioId, path: row.path, bytes: null }
      if (row.status === 'ready') return known

      const file = await openUpload(files, row.uploadPath)
      // Gone, because the clean copy has just been made.
      if (!file) return row.hasArrived ? known : null
      const refusal = await whyRefuse(row.contentType, file)
      if (!refusal) return { audioId, path: row.path, bytes: file.size }
      await db.transaction(async (tx) => {
        await tx.query(`update media set status = 'refused', arrived_at = now() where id = $1`, [audioId])
        await trash.add(tx, [row.uploadPath])
      })
      background(trash.empty())
      return refusal
    },

    /**
     * Part of the transaction that saves the turn, so a recording in use is never cleared away.
     * False when it already belongs to something.
     */
    async use(tx: DatabasePort, { audioId, bytes }: Recording): Promise<boolean> {
      const [media] = await tx.query<{ isNew: boolean; isClean: boolean }>(
        `select arrived_at is null as "isNew", path = upload_path as "isClean"
           from media where id = $1 and deleted_at is null and status <> 'refused' for update`,
        [audioId],
      )
      if (!media) throw new Error('A recording disappeared while being used')
      if (!(await isUnused(tx, audioId))) return false
      if (!media.isNew) return true
      await tx.query('update media set arrived_at = now(), bytes = coalesce($2, bytes), status = $3 where id = $1', [
        audioId,
        bytes,
        media.isClean ? 'ready' : 'waiting',
      ])
      if (!media.isClean) await noteArrival(tx, audioId)
      return true
    },
  }
}
