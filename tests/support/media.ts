import type { Output } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { Bytes } from './made/bytes'
import { must } from './people'
import type { Opened } from './storage'
import type { World } from './world'

export interface Media {
  id: string
  kind: 'voice' | 'picture' | 'video' | 'page'
  contentType: string
  bytes: number
  status: 'waiting' | 'ready' | 'refused'
}
export type SeenMedia = Media & { url: string | null; expiresAt: string | null }
interface Upload {
  mediaId: string
  uploadUrl: string
  expiresAt: string
}

export const startMedia = (call: Call, input: { kind: string; contentType: string; bytes: unknown }) =>
  send<Upload>(call, 'startMedia', input)
export const finishMedia = (call: Call, mediaId: string) =>
  send<Media>(call, 'finishMedia', { mediaId, status: 'sent' })
export const seeMedia = (call: Call, mediaId: string) => send<SeenMedia>(call, 'seeMedia', { mediaId })
export const deleteMedia = (call: Call, mediaId: string) => send<Output<'signOut'>>(call, 'deleteMedia', { mediaId })

export interface Sending {
  kind?: string
  contentType: string
  /** What the phone says before sending. The truth, unless a test says otherwise. */
  told?: number
}

/** Sends a file, but doesn't say it has arrived. */
export async function uploads(world: World, call: Call, file: Bytes, sending: Sending): Promise<string> {
  const { kind = 'picture', contentType, told = file.length } = sending
  const { mediaId, uploadUrl } = must(await startMedia(call, { kind, contentType, bytes: told }))
  world.upload(uploadUrl, file)
  return mediaId
}

/** Sends a file, and waits until Anvaya has looked at it. */
export async function sends(world: World, call: Call, file: Bytes, sending: Sending): Promise<string> {
  const mediaId = await uploads(world, call, file, sending)
  must(await finishMedia(call, mediaId))
  await world.settle()
  return mediaId
}

/** What somebody sees when they open it. Null when there is nothing to open. */
export async function opens(world: World, call: Call, mediaId: string): Promise<Opened | null> {
  const seen = must(await seeMedia(call, mediaId))
  return seen.url === null ? null : world.files.open(seen.url)
}
