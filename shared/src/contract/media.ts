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
    summary: 'Get an address to send a file to',
    tag: 'Media',
    statuses: [201],
    made: { at: '/media/:mediaId', from: 'mediaId' },
    access: signedIn,
    // Any type may be asked for, so a wrong one is refused as `file_type_refused`.
    input: z.object({ kind: MediaKind, contentType: z.string().max(100), bytes: z.int().min(1) }),
    output: z.object({ mediaId: MediaId, uploadUrl: z.url(), expiresAt: Timestamp }),
  },
  finishMedia: {
    method: 'PATCH',
    path: '/media/:mediaId',
    summary: 'Say that a file has been sent',
    tag: 'Media',
    statuses: [200],
    access: member('change_media', 'media'),
    input: One.extend({ status: z.literal('sent') }),
    output: Media,
  },
  /** `url` is null until the file is `ready`. */
  seeMedia: {
    method: 'GET',
    path: '/media/:mediaId',
    summary: 'See how a file is doing, and get a short-lived link to it',
    tag: 'Media',
    statuses: [200],
    access: member('see_media', 'media'),
    input: One,
    output: Media.extend({ url: z.url().nullable(), expiresAt: Timestamp.nullable() }),
  },
  deleteMedia: {
    method: 'DELETE',
    path: '/media/:mediaId',
    summary: 'Delete one of your files',
    tag: 'Media',
    statuses: [204],
    access: member('change_media', 'media'),
    input: One,
    output: Done,
  },
})
