import type { MediaKind } from '@anvaya/shared'
import type { DatabasePort, FilesPort, TemporaryLink } from '../../integrations/ports'
import type { SharedFile } from '../safety'
import type { Trash } from '../trash'

export interface CopiesNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'playLink' | 'size' | 'read' | 'writeStream'>
  trash: Pick<Trash, 'add'>
}

/** Longer than a link to it works. */
const KEPT_FOR = '15 minutes'
/** For a file whose record has gone. */
const USUAL_TYPE: Record<MediaKind, string> = {
  picture: 'image/jpeg',
  page: 'image/jpeg',
  video: 'video/mp4',
  voice: 'audio/webm',
  voice_sample: 'audio/webm',
}

/**
 * The place of a file begins with the id of whoever it belongs to, and a link shows that place. So an admin gets a copy
 * in a place that says nothing. It is listed for deletion before it is made. Null when the file has gone.
 */
export const createCopies =
  ({ db, files, trash }: CopiesNeeds) =>
  async ({ path, kind }: Pick<SharedFile, 'path' | 'kind'>): Promise<TemporaryLink | null> => {
    const bytes = await files.size(path)
    if (bytes === null) return null
    const [known] = await db.query<{ type: string }>('select content_type as type from media where path = $1', [path])
    const copy = `looks/${crypto.randomUUID()}`
    await trash.add(db, [copy], KEPT_FOR)
    const contentType = known?.type ?? USUAL_TYPE[kind]
    await files.writeStream({ path: copy, contentType, bytes, content: await files.read(path) })
    return files.playLink(copy)
  }
