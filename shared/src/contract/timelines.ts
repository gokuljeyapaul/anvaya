import { z } from 'zod'
import { endpoints } from '../endpoint'
import { ChildId, CircleId, LetterDraftId, PostId, SendId } from '../ids'
import { Entry, Happened, Post, SeenThing, Sharing } from '../timeline'
import { Done, listOf, Mark, MediaIds, member, MOST_CIRCLES, Only, Paging, signedIn, Text } from './parts'

const One = z.object({ postId: PostId })
const InCircle = z.object({ postId: PostId, circleId: CircleId })

/** There is no year 0. */
const Day = z.iso.date().refine((day) => day >= '0001-01-01')

const Ordered = Paging.extend({
  /** By when things arrived, or by when they happened. The second leaves out what nobody can date. */
  order: z.enum(['arrived', 'happened']).default('arrived'),
  /**
   * Days such as 1974-06-02, both included, in the same order: the day it arrived where the person looking lives, or the
   * day it happened. "June 1974" and "1974" are there when any day of them is.
   */
  from: Day.optional(),
  to: Day.optional(),
})
const isForwards = ({ from, to }: { from?: string | undefined; to?: string | undefined }) =>
  from === undefined || to === undefined || from <= to
const Page = listOf(Entry)

/** Posts, and the timelines that show them beside questions, stories and replies. */
export const timelines = endpoints({
  createPost: {
    method: 'POST',
    path: '/posts',
    summary: 'Write a post, for yourself or for circles',
    tag: 'Timelines',
    statuses: [201, 200],
    made: { at: '/posts/:postId', from: 'id' },
    access: signedIn,
    input: z
      .object({
        text: Text,
        mediaIds: MediaIds,
        happened: Happened.nullable(),
        circleIds: z.array(CircleId).max(MOST_CIRCLES),
        /** Gone once the post is made. Its pages always go along, and a recording only when it is in `mediaIds`. */
        draftId: LetterDraftId.optional(),
        /** Their own child, whom they post it for. They stay its writer. */
        forChildId: ChildId.optional(),
        /** The same thing sent again under the same id gives back the first, with 200. */
        sendId: SendId.optional(),
      })
      .refine(({ text, mediaIds, draftId }) => text !== null || mediaIds.length > 0 || draftId !== undefined),
    output: Post,
  },
  /** Their own, the last one written first. */
  seePosts: {
    method: 'GET',
    path: '/posts',
    summary: 'See your own posts, or only those nobody else sees',
    tag: 'Timelines',
    statuses: [200],
    access: signedIn,
    input: Paging.extend({ private: Only }),
    output: listOf(Post),
  },
  seePost: {
    method: 'GET',
    path: '/posts/:postId',
    summary: 'See one post',
    tag: 'Timelines',
    statuses: [200],
    access: member('see_post', 'post'),
    input: One,
    output: Post,
  },
  /** What isn't sent stays as it is. It keeps its place on every timeline, and says only that it was changed. */
  changePost: {
    method: 'PATCH',
    path: '/posts/:postId',
    summary: 'Correct the words of a post, when it happened, or which child it is for',
    tag: 'Timelines',
    statuses: [200],
    access: member('change_post', 'post'),
    input: One.extend({
      text: Text.optional(),
      happened: Happened.nullable().optional(),
      /** Null when it is for no child any more. */
      forChildId: ChildId.nullable().optional(),
    }).refine(
      ({ text, happened, forChildId }) => text !== undefined || happened !== undefined || forChildId !== undefined,
    ),
    output: Post,
  },
  deletePost: {
    method: 'DELETE',
    path: '/posts/:postId',
    summary: 'Delete a post',
    tag: 'Timelines',
    statuses: [204],
    access: member('change_post', 'post'),
    input: One,
    output: Done,
  },
  /** Before it is shared with a circle, and after. Asking shares nothing. */
  seePostSharing: {
    method: 'GET',
    path: '/posts/:postId/circles/:circleId',
    summary: 'See who in a circle a post would reach, and when',
    tag: 'Timelines',
    statuses: [200],
    access: member('change_post', 'post'),
    input: InCircle,
    output: Sharing,
  },
  /**
   * For exactly the people that `seePostSharing` showed: `look_again` when that has changed. What nobody else could see
   * yet, or is for a child, waits before it opens. Sharing it again changes nothing.
   */
  sharePost: {
    method: 'PUT',
    path: '/posts/:postId/circles/:circleId',
    summary: 'Share a post with a circle',
    tag: 'Timelines',
    statuses: [204],
    access: member('change_post', 'post'),
    input: InCircle.extend({ mark: Mark }),
    output: Done,
  },
  /** Before it has opened, nobody else ever learns of it. After that, it is gone from everywhere at once. */
  unsharePost: {
    method: 'DELETE',
    path: '/posts/:postId/circles/:circleId',
    summary: 'Stop sharing a post with a circle',
    tag: 'Timelines',
    statuses: [204],
    access: member('change_post', 'post'),
    input: InCircle,
    output: Done,
  },

  /** They have opened it, so it is no longer new to them. Nobody else is ever told. */
  markSeen: {
    method: 'PUT',
    path: '/me/seen',
    summary: 'Say that you have opened a post, a letter or a memory',
    tag: 'Timelines',
    statuses: [204],
    access: signedIn,
    input: z.object({ what: SeenThing }),
    output: Done,
  },
  seeTimeline: {
    method: 'GET',
    path: '/me/timeline',
    summary: 'See your own timeline',
    tag: 'Timelines',
    statuses: [200],
    access: signedIn,
    input: Ordered.refine(isForwards),
    output: Page,
  },
  seeCircleTimeline: {
    method: 'GET',
    path: '/circles/:circleId/timeline',
    summary: 'See the timeline of a circle',
    tag: 'Timelines',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: Ordered.extend({ circleId: CircleId }).refine(isForwards),
    output: Page,
  },
})
