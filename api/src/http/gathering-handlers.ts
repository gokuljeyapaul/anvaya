import type { Circles } from '../core/circles'
import type { Stories } from '../core/stories'
import { allow, DONE, orInvalid, orMissing, orRefused } from './results'
import type { Handlers } from './types'

/** What gathers around a question. */
export function createGatheringHandlers(stories: Stories, circles: Pick<Circles, 'noteOpened'>) {
  return {
    handOver: async (input, { caller, wasThere }) => {
      const { isNew, ...asked } = orRefused(orInvalid(await stories.handOver(caller.personId, input)))
      if (!isNew) wasThere()
      return asked
    },
    seeGathering: async ({ threadId }, { caller }) => {
      const gathering = orMissing(await stories.seeGathering(caller.personId, threadId))
      circles.noteOpened(gathering.circleId)
      return gathering
    },
    addSide: async (input, { caller, wasThere }) => {
      const { turn, isNew } = orRefused(orInvalid(await stories.addSide(caller.personId, input)))
      if (!isNew) wasThere()
      return turn
    },
    seeSideHint: async (input, { caller }) => ({
      soundsLikeItsOwn: await stories.sideHint(caller.personId, input),
    }),
    leaveGathering: async ({ threadId }, { caller }) => {
      allow(await stories.leaveGathering(caller.personId, threadId), 'left')
      return DONE
    },
  } satisfies Handlers
}
