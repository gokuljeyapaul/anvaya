import { z } from 'zod'
import { endpoints } from '../endpoint'
import { MediaId } from '../ids'
import { Media, MediaKind, Timestamp } from '../models'
import { member, signedIn, Done } from './parts'

const One = z.object({ mediaId: MediaId })

/** Voices, pictures, videos and handwritten pages. All go through one door. */
export const media = endpoints({
  /** The phone then sends the file to `uploadUrl`, and says so with `finishMedia`. */
  startMedia: {
    method: 'POST',
    path: '/media',
    access: signedIn,
    // Any type may be asked for, so a wrong one is refused as `file_type_refused`.
    input: z.object({ kind: MediaKind, contentType: z.string().max(100), bytes: z.int().min(1) }),
    output: z.object({ mediaId: MediaId, uploadUrl: z.url(), expiresAt: Timestamp }),
  },
  finishMedia: {
    method: 'POST',
    path: '/media/:mediaId/finish',
    access: member('change_media', 'media'),
    input: One,
    output: Media,
  },
  /** `url` is null until the file is `ready`. */
  seeMedia: {
    method: 'GET',
    path: '/media/:mediaId',
    access: member('see_media', 'media'),
    input: One,
    output: Media.extend({ url: z.url().nullable(), expiresAt: Timestamp.nullable() }),
  },
  deleteMedia: {
    method: 'DELETE',
    path: '/media/:mediaId',
    access: member('change_media', 'media'),
    input: One,
    output: Done,
  },
})
