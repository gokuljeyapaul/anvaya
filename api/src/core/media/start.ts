import { MediaId } from '@anvaya/shared'
import type { MediaKind } from '@anvaya/shared'
import type { DatabasePort, TemporaryLink } from '../../integrations/ports'
import type { MediaNeeds } from './needs'
import { whyNot } from './rules'
import type { Refusal } from './rules'
import { takeShare } from './share'
import type { Sender, ShareIsUp } from './share'

export interface NewMedia {
  kind: MediaKind
  contentType: string
  bytes: number
}
export type NoRoom = Refusal | ShareIsUp
type Needs = Pick<MediaNeeds, 'files' | 'limits' | 'now'>

/** Makes room for a file, and a link to send it to. Part of a transaction. */
export async function makeRoom(
  tx: DatabasePort,
  { files, limits, now }: Needs,
  sender: Sender,
  { kind, contentType, bytes }: NewMedia,
): Promise<(TemporaryLink & { mediaId: MediaId }) | NoRoom> {
  const refusal =
    whyNot(limits, { kind, contentType, bytes }) ?? (await takeShare(tx, limits, { ...sender, bytes, now: now() }))
  if (refusal) return refusal
  const { owner } = sender
  const mediaId = MediaId.parse(crypto.randomUUID())
  const uploadPath = `${owner}/${mediaId}`
  // The clean copy is never where the phone can still send something.
  await tx.query(
    `insert into media (id, owner_id, kind, content_type, bytes, upload_path, path)
     values ($1, $2, $3, $4, $5, $6, $6 || '/clean')`,
    [mediaId, owner, kind, contentType, bytes, uploadPath],
  )
  return { mediaId, ...(await files.uploadLink({ path: uploadPath, contentType, bytes })) }
}
