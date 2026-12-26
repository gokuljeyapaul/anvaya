import { z } from 'zod'
import { endpoints } from '../endpoint'
import { Gathering } from '../gathering'
import { PersonId, ThreadId } from '../ids'
import { canBeKept, Turn } from '../models'
import { Done, member } from './parts'
import { AskedThread, Said } from './stories'

const One = z.object({ threadId: ThreadId })

/** What grows around a question. A side is a thread of its own, so all that can be done with a story works for it too. */
export const gatherings = endpoints({
  /** The same one for each of its threads. */
  seeGathering: {
    method: 'GET',
    path: '/threads/:threadId/gathering',
    summary: 'See a question with its story, and what others added to it',
    tag: 'Stories',
    statuses: [200],
    access: member('hear', 'thread'),
    input: One,
    output: Gathering,
  },
  /**
   * For the whole circle, once it was looked at. The same recording or the same words sent again are the same side.
   * `threadId` in the answer is the thread of this side.
   */
  addSide: {
    method: 'POST',
    path: '/threads/:threadId/sides',
    summary: 'Add your own side to a story, spoken or written',
    tag: 'Stories',
    statuses: [201, 200],
    made: { at: '/threads/:threadId', from: 'threadId' },
    access: member('add_side', 'thread'),
    input: One.extend({ said: Said }),
    output: Turn,
  },
  /** Keeps nothing, and refuses nothing. False as well when nobody can say. */
  seeSideHint: {
    method: 'POST',
    path: '/threads/:threadId/sides/hint',
    summary: 'Ask whether some words sound like a story of their own',
    tag: 'Stories',
    statuses: [200],
    access: member('add_side', 'thread'),
    input: One.extend({ text: z.string().trim().min(1).max(1000).refine(canBeKept) }),
    output: z.object({ soundsLikeItsOwn: z.boolean() }),
  },
  /** Only a side can, and what was added to it goes along. The recording and who may hear it stay as they are. */
  leaveGathering: {
    method: 'DELETE',
    path: '/threads/:threadId/gathering',
    summary: 'Make a side a story of its own',
    tag: 'Stories',
    statuses: [204],
    access: member('leave_gathering', 'thread'),
    input: One,
    output: Done,
  },
  /**
   * The same question, words and voice, in a thread of its own. The first isn't waited for any more, though a story
   * from them is still welcome. Sent again for the same person, it is the same thread with a new link.
   */
  handOver: {
    method: 'POST',
    path: '/threads/:threadId/handover',
    summary: 'Ask somebody else the same question instead',
    tag: 'Stories',
    statuses: [201, 200],
    made: { at: '/threads/:threadId', from: 'thread.id' },
    access: member('hand_over', 'thread'),
    input: One.extend({ tellerId: PersonId, withoutJoining: z.boolean() }),
    output: AskedThread,
  },
})
