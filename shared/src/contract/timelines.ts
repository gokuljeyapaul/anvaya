import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, MediaId, PostId } from '../ids'
import { Entry, Happened, Post } from '../timeline'
import { Done, member, signedIn } from './parts'

const LONGEST_TEXT = 5000
const MOST_MEDIA = 10
const MOST_CIRCLES = 50

const Text = z
  .string()
  .trim()
  .max(LONGEST_TEXT)
  // A database can't keep this one character.
  .refine((text) => !text.includes('\0'))
  .transform((text) => (text === '' ? null : text))
  .nullable()

const One = z.object({ postId: PostId })
const InCircle = z.object({ postId: PostId, circleId: CircleId })

/** These arrive in the address, so a number arrives as text. */
const Paging = z.object({
  /** `next` from the page before. */
  before: z.string().min(1).max(500).optional(),
  limit: z.coerce.number<number | string>().int().min(1).max(50).default(20),
  /** By when things arrived, or by when they happened. The second leaves out what nobody can date. */
  order: z.enum(['arrived', 'happened']).default('arrived'),
})
const Page = z.object({ items: z.array(Entry), next: z.string().nullable() })

/** Posts, and the timelines that show them beside questions, stories and replies. */
export const timelines = endpoints({
  createPost: {
    method: 'POST',
    path: '/posts',
    access: signedIn,
    input: z
      .object({
        text: Text,
        mediaIds: z.array(MediaId).max(MOST_MEDIA),
        happened: Happened.nullable(),
        circleIds: z.array(CircleId).max(MOST_CIRCLES),
      })
      .refine(({ text, mediaIds }) => text !== null || mediaIds.length > 0),
    output: Post,
  },
  seePost: {
    method: 'GET',
    path: '/posts/:postId',
    access: member('see_post', 'post'),
    input: One,
    output: Post,
  },
  deletePost: {
    method: 'DELETE',
    path: '/posts/:postId',
    access: member('change_post', 'post'),
    input: One,
    output: Done,
  },
  sharePost: {
    method: 'PUT',
    path: '/posts/:postId/circles/:circleId',
    access: member('change_post', 'post'),
    input: InCircle,
    output: Done,
  },
  unsharePost: {
    method: 'DELETE',
    path: '/posts/:postId/circles/:circleId',
    access: member('change_post', 'post'),
    input: InCircle,
    output: Done,
  },

  seeTimeline: { method: 'GET', path: '/timeline', access: signedIn, input: Paging, output: Page },
  seeCircleTimeline: {
    method: 'GET',
    path: '/circles/:circleId/timeline',
    access: member('see_circle', 'circle'),
    input: Paging.extend({ circleId: CircleId }),
    output: Page,
  },
})
