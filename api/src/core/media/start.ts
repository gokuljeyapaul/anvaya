import { MediaId } from '@anvaya/shared'
import type { MediaKind, PersonId } from '@anvaya/shared'
import type { TemporaryLink } from '../../integrations/ports'
import type { MediaNeeds } from './needs'
import { needsCleaning } from './rules'

export interface NewMedia {
  ownerId: PersonId
  kind: MediaKind
  contentType: string
  /** Null for a recording, whose length nobody knows yet. */
  bytes: number | null
}

/** Makes room for a file, and a link to send it to. */
export async function makeRoom(
  { db, files }: Pick<MediaNeeds, 'db' | 'files'>,
  { ownerId, kind, contentType, bytes }: NewMedia,
): Promise<TemporaryLink & { mediaId: MediaId }> {
  const mediaId = MediaId.parse(crypto.randomUUID())
  const uploadPath = `${ownerId}/${mediaId}`
  await db.query(
    `insert into media (id, owner_id, kind, content_type, bytes, upload_path, path)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      mediaId,
      ownerId,
      kind,
      contentType,
      bytes,
      uploadPath,
      needsCleaning(kind, contentType) ? `${uploadPath}/clean` : uploadPath,
    ],
  )
  return { mediaId, ...(await files.uploadLink({ path: uploadPath, contentType, bytes })) }
}
