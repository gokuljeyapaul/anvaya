import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, MemoryId, SendId } from '../ids'
import { Memory, Put } from '../memory'
import { Timestamp, Title } from '../models'
import { Happened, MemoryCard, Sharing } from '../timeline'
import { Done, listOf, Mark, member, MOST_CIRCLES, Only, Paging, signedIn, Text } from './parts'

const MOST_THINGS = 100

const One = z.object({ memoryId: MemoryId })
const InCircle = z.object({ memoryId: MemoryId, circleId: CircleId })
const Page = listOf(MemoryCard)

const Words = z.object({
  title: Title,
  text: Text,
  happened: Happened.nullable(),
  /** In the order they are shown. Only what its owner can open now, and no letter that can still be taken back. */
  things: z.array(Put).max(MOST_THINGS),
})

/** What people gather under a title. Putting something in a memory never shows it to anybody new. */
export const memories = endpoints({
  createMemory: {
    method: 'POST',
    path: '/memories',
    summary: 'Gather things under a title',
    tag: 'Memories',
    statuses: [201, 200],
    made: { at: '/memories/:memoryId', from: 'id' },
    access: signedIn,
    input: Words.extend({
      circleIds: z.array(CircleId).max(MOST_CIRCLES),
      /** The same thing sent again under the same id gives back the first, with 200. */
      sendId: SendId.optional(),
    }),
    output: Memory,
  },
  /** Their own, the last one made first. */
  seeMemories: {
    method: 'GET',
    path: '/memories',
    summary: 'See your own memories, or only those nobody else sees',
    tag: 'Memories',
    statuses: [200],
    access: signedIn,
    input: Paging.extend({ private: Only }),
    output: Page,
  },
  seeMemory: {
    method: 'GET',
    path: '/memories/:memoryId',
    summary: 'See one memory, with what you may see in it',
    tag: 'Memories',
    statuses: [200],
    access: member('see_memory', 'memory'),
    input: One,
    output: Memory,
  },
  /**
   * Everything at once: what is left out here is taken out of the memory. A file that is left out is deleted. So
   * `changedAt` says which one they saw, and it is `look_again` when that isn't the last any more.
   */
  changeMemory: {
    method: 'PUT',
    path: '/memories/:memoryId',
    summary: 'Change everything in a memory at once',
    tag: 'Memories',
    statuses: [200],
    access: member('change_memory', 'memory'),
    input: Words.extend({ memoryId: MemoryId, changedAt: Timestamp }),
    output: Memory,
  },
  deleteMemory: {
    method: 'DELETE',
    path: '/memories/:memoryId',
    summary: 'Delete a memory',
    tag: 'Memories',
    statuses: [204],
    access: member('change_memory', 'memory'),
    input: One,
    output: Done,
  },
  /** Before it is shared with a circle, and after. Asking shares nothing. */
  seeMemorySharing: {
    method: 'GET',
    path: '/memories/:memoryId/circles/:circleId',
    summary: 'See who in a circle a memory would reach, and when',
    tag: 'Memories',
    statuses: [200],
    access: member('change_memory', 'memory'),
    input: InCircle,
    output: Sharing,
  },
  /** Like `sharePost`. It is for a child when something in it is. */
  shareMemory: {
    method: 'PUT',
    path: '/memories/:memoryId/circles/:circleId',
    summary: 'Share a memory with a circle',
    tag: 'Memories',
    statuses: [204],
    access: member('change_memory', 'memory'),
    input: InCircle.extend({ mark: Mark }),
    output: Done,
  },
  unshareMemory: {
    method: 'DELETE',
    path: '/memories/:memoryId/circles/:circleId',
    summary: 'Stop sharing a memory with a circle',
    tag: 'Memories',
    statuses: [204],
    access: member('change_memory', 'memory'),
    input: InCircle,
    output: Done,
  },
  /** Those shared with a circle, the last one shared first. */
  seeCircleMemories: {
    method: 'GET',
    path: '/circles/:circleId/memories',
    summary: 'See the memories shared with a circle',
    tag: 'Memories',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: Paging.extend({ circleId: CircleId }),
    output: Page,
  },
})
