import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, PostId } from '../ids'
import { Envelope } from '../letter'
import { Entry, Happened, Post } from '../timeline'
import { Done, MediaIds, member, Paging, signedIn, Text } from './parts'

const MOST_CIRCLES = 50

const One = z.object({ postId: PostId })
const InCircle = z.object({ postId: PostId, circleId: CircleId })

const Ordered = Paging.extend({
  /** By when things arrived, or by when they happened. The second leaves out what nobody can date. */
  order: z.enum(['arrived', 'happened']).default('arrived'),
})
const Page = z.object({ items: z.array(Entry), next: z.string().nullable() })
/** Only on the first page, and left out when nothing is coming. */
const OwnPage = Page.extend({ onTheWay: z.array(Envelope).optional() })

/** Posts, and the timelines that show them beside questions, stories and replies. */
export const timelines = endpoints({
  createPost: {
    method: 'POST',
    path: '/posts',
    access: signedIn,
    input: z
      .object({
        text: Text,
        mediaIds: MediaIds,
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

  seeTimeline: { method: 'GET', path: '/timeline', access: signedIn, input: Ordered, output: OwnPage },
  seeCircleTimeline: {
    method: 'GET',
    path: '/circles/:circleId/timeline',
    access: member('see_circle', 'circle'),
    input: Ordered.extend({ circleId: CircleId }),
    output: Page,
  },
})
