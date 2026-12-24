import { AudioId } from '@anvaya/shared'
import type { Output, PersonId } from '@anvaya/shared'
import type { FilesPort } from '../../integrations/ports'

export async function startUpload(
  files: FilesPort,
  owner: PersonId,
  contentType: string,
): Promise<Output<'startUpload'>> {
  const audioId = AudioId.parse(crypto.randomUUID())
  const { url, expiresAt } = await files.uploadLink({ path: pathOf(owner, audioId), contentType })
  return { audioId, uploadUrl: url, expiresAt }
}

/** The path of a finished recording, or null. Only looks in the owner's folder, so nobody can use another's. */
export async function findRecording(files: FilesPort, owner: PersonId, audioId: AudioId): Promise<string | null> {
  const path = pathOf(owner, audioId)
  return (await files.exists(path)) ? path : null
}

function pathOf(owner: PersonId, audioId: AudioId): string {
  return `${owner}/${audioId}`
}
