import type { MediaKind } from '@anvaya/shared'
import type { FilesPort } from '../../integrations/ports'
import { clean, cleanSample, isReally, Unclean } from './cleaning'
import type { Bytes, Cleaned, Upload } from './cleaning'
import { dropLateCopy } from './clearing'
import type { MediaNeeds } from './needs'
import { mostBytes } from './rules'

interface Arrived {
  id: string
  kind: MediaKind
  contentType: string
  uploadPath: string
  path: string
}

/** Looks at a file that has arrived, and makes the copy that may be shown. Doing it twice changes nothing. */
export function createLook({ db, files, trash, limits }: MediaNeeds) {
  return async (mediaId: string): Promise<void> => {
    const [media] = await db.query<Arrived>(
      `select id, kind, content_type as "contentType", upload_path as "uploadPath", path from media
        where id = $1 and status = 'waiting' and arrived_at is not null and deleted_at is null`,
      [mediaId],
    )
    if (!media) return
    let bytes: number | null
    try {
      bytes = await makeCopy(media)
    } catch (error) {
      if (!(await clearedMeanwhile(media))) throw error
      return
    }
    await note(media, bytes)
    await trash.empty()
  }

  /** How big it is, or null when it must be refused. */
  async function makeCopy({ kind, contentType, uploadPath, path }: Arrived): Promise<number | null> {
    const file = await openUpload(files, uploadPath)
    if (!file) throw new Error('A file that had arrived is missing')
    if (file.size > mostBytes(limits, kind) || !(await isReally(contentType, file))) return null
    if (path === uploadPath) return file.size

    const { result, wasRefused } = await orRefused(
      kind === 'voice_sample' ? cleanSample(file) : clean(contentType, file),
    )
    if (!result) return null
    try {
      await files.writeStream({ path, contentType, ...result })
      return result.bytes
    } catch (error) {
      if (wasRefused()) return null
      throw error
    }
  }

  async function note(media: Arrived, bytes: number | null): Promise<void> {
    await db.transaction(async (tx) => {
      const noted = await tx.query(
        `update media set status = $2, bytes = coalesce($3, bytes)
          where id = $1 and status = 'waiting' and deleted_at is null returning 1`,
        [media.id, bytes === null ? 'refused' : 'ready', bytes],
      )
      if (noted.length === 0) await dropLateCopy(tx, trash, media)
      else if (bytes === null || media.path !== media.uploadPath) await trash.add(tx, [media.uploadPath])
    })
  }

  /** True when it was deleted while we were looking, which is no failure. */
  async function clearedMeanwhile(media: Arrived): Promise<boolean> {
    const waiting = await db.query(`select 1 from media where id = $1 and status = 'waiting' and deleted_at is null`, [
      media.id,
    ])
    if (waiting.length > 0) return false
    await dropLateCopy(db, trash, media)
    await trash.empty()
    return true
  }
}

/** Null when nothing is there. */
export async function openUpload(files: FilesPort, path: string): Promise<Upload | null> {
  const size = await files.size(path)
  return size === null ? null : { size, read: (from, to) => files.read(path, { from, to }) }
}

/** Storage may wrap an error from the stream in one of its own, so the stream itself remembers why it stopped. */
async function orRefused(cleaning: Promise<Cleaned>): Promise<{ result: Cleaned | null; wasRefused: () => boolean }> {
  let refused = false
  const watch = (error: unknown) => {
    refused ||= error instanceof Unclean
    return error
  }
  try {
    const { bytes, content } = await cleaning
    return { result: { bytes, content: watched(content, watch) }, wasRefused: () => refused }
  } catch (error) {
    if (error instanceof Unclean) return { result: null, wasRefused: () => true }
    throw error
  }
}

function watched(content: ReadableStream<Bytes>, watch: (error: unknown) => unknown): ReadableStream<Bytes> {
  const reader = content.getReader()
  return new ReadableStream({
    async pull(out) {
      try {
        const { done, value } = await reader.read()
        if (done) out.close()
        else out.enqueue(value)
      } catch (error) {
        out.error(watch(error))
      }
    },
    cancel: (reason) => reader.cancel(reason),
  })
}
