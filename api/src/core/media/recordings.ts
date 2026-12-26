import type { AudioId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { clean, isReally, secondsOf, Unclean } from './cleaning'
import type { Upload } from './cleaning'
import { openUpload, unlessGone } from './look'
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
  /** How long it lasts, if we have just counted that. */
  seconds: number | null
}

/** Recordings for questions, stories and replies. A wrong one is refused at once, while the phone still has it. */
export function createRecordings({ db, files, trash, limits, background, noteArrival }: MediaNeeds) {
  async function hearAll(contentType: string, file: Upload): Promise<Refusal | { seconds: number | null }> {
    if (file.size > mostBytes(limits, 'voice')) return 'file_too_big'
    if (!(await isReally(contentType, file))) return 'file_type_refused'
    try {
      // All of it. Found out later, it would be too late to ask someone to tell their story again.
      const { content, heard } = await clean('voice', contentType, file)
      await content.pipeTo(new WritableStream())
      return { seconds: secondsOf(heard) }
    } catch (error) {
      if (error instanceof Unclean) return 'file_type_refused'
      throw error
    }
  }

  return {
    /** For one that came before anybody counted. Null when nobody can. */
    async countSeconds({ path, contentType }: { path: string; contentType: string }): Promise<number | null> {
      const file = await openUpload(files, path)
      const heard = file && (await hearAll(contentType, file))
      const seconds = heard && typeof heard !== 'string' ? heard.seconds : null
      if (seconds !== null) await db.query('update media set seconds = $2 where path = $1', [path, seconds])
      return seconds
    },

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
      const known = { audioId, path: row.path, bytes: null, seconds: null }
      if (row.status === 'ready') return known

      const file = await openUpload(files, row.uploadPath)
      const heard = file && (await unlessGone(files, row.uploadPath, hearAll(row.contentType, file)))
      // Gone, because the clean copy has just been made.
      if (heard === null) return row.hasArrived ? known : null
      if (typeof heard !== 'string') return { audioId, path: row.path, bytes: file?.size ?? null, ...heard }
      await db.transaction(async (tx) => {
        await tx.query(`update media set status = 'refused', arrived_at = now() where id = $1`, [audioId])
        await trash.add(tx, [row.uploadPath])
      })
      background(trash.empty())
      return heard
    },

    /**
     * Part of the transaction that saves the turn, so a recording in use is never cleared away.
     * False when it already belongs to something.
     */
    async use(tx: DatabasePort, { audioId, bytes, seconds }: Recording): Promise<boolean> {
      const [media] = await tx.query<{ isNew: boolean }>(
        `select arrived_at is null as "isNew" from media where id = $1 and deleted_at is null and status <> 'refused' for update`,
        [audioId],
      )
      if (!media) throw new Error('A recording disappeared while being used')
      if (!(await isUnused(tx, audioId))) return false
      if (!media.isNew) return true
      await tx.query(
        'update media set arrived_at = now(), bytes = coalesce($2, bytes), seconds = coalesce($3, seconds) where id = $1',
        [audioId, bytes, seconds],
      )
      await noteArrival(tx, audioId)
      return true
    },
  }
}
