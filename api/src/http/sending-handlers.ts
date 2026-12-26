import type { CircleId, LetterId, MemoryId, PostId, ThreadId } from '@anvaya/shared'
import type { SentOnce } from '../access/sent-once'
import type { Circles } from '../core/circles'
import type { Letters } from '../core/letters'
import type { Memories } from '../core/memories'
import type { Posts } from '../core/posts'
import type { Stories } from '../core/stories'
import { AppError } from './app-error'
import { orInvalid, orRefused } from './results'
import type { Handlers } from './types'

export interface SendingModules {
  circles: Circles
  letters: Letters
  memories: Memories
  posts: Posts
  sentOnce: SentOnce
  stories: Stories
}

/** What somebody sends to their family, and the circle it goes to. Sent twice under the same id, it is still one thing. */
export function createSendingHandlers({ circles, letters, memories, posts, sentOnce, stories }: SendingModules) {
  return {
    startCircle: async (input, { caller: { personId: by }, wasThere }) =>
      orRefused(
        await sentOnce.send({ by, action: 'circle', input }, wasThere, {
          make: (sending) => circles.start(by, input, sending),
          seeAgain: (circleId: CircleId) => circles.find(by, circleId),
        }),
      ),
    createPost: async (input, { caller: { personId: by }, wasThere }) =>
      orRefused(
        await sentOnce.send({ by, action: 'post', input }, wasThere, {
          make: (sending) => posts.create(by, input, sending),
          seeAgain: (postId: PostId) => posts.see(by, postId),
        }),
      ),
    createMemory: async (input, { caller: { personId: by }, wasThere }) =>
      orRefused(
        await sentOnce.send({ by, action: 'memory', input }, wasThere, {
          make: (sending) => memories.create(by, input, sending),
          seeAgain: (memoryId: MemoryId) => memories.see(by, memoryId),
        }),
      ),
    sendLetter: async (input, { caller: { personId: by }, wasThere }) => {
      const sent = await sentOnce.send({ by, action: 'letter', input }, wasThere, {
        make: (sending) => letters.send(by, input, sending),
        seeAgain: (letterId: LetterId) => letters.see(by, letterId),
      })
      if (typeof sent === 'object' && 'cityNeeded' in sent) throw new AppError('city_needed', sent.cityNeeded)
      return orRefused(sent)
    },
    ask: async (input, { caller: { personId: by }, wasThere }) =>
      orRefused(
        orInvalid(
          await sentOnce.send({ by, action: 'question', input }, wasThere, {
            make: (sending) => stories.ask(by, input, sending),
            seeAgain: (threadId: ThreadId, sending) => stories.askedBefore(by, threadId, sending),
          }),
        ),
      ),
  } satisfies Handlers
}
