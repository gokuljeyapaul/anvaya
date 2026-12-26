import type { Children } from '../core/children'
import type { Tags } from '../core/tags'
import { allow, DONE, orRefused, whole } from './results'
import type { Handlers } from './types'

type ParentsEndpoint =
  | 'seeChildCircles'
  | 'allowChild'
  | 'keepChildOut'
  | 'seeParents'
  | 'askParent'
  | 'takeBackAsking'
  | 'seeParentRequests'
  | 'becomeParent'
  | 'stepBack'
type TagsEndpoint = 'seeMyTag' | 'setMyTag' | 'removeMyTag' | 'takeOutTag' | 'seeCircleChildren'

/** Who looks after a child, and where that child may be. And who somebody is in one circle. */
export function createParentsHandlers(
  { circles, parents }: Pick<Children, 'circles' | 'parents'>,
  tags: Tags,
): Pick<Handlers, ParentsEndpoint | TagsEndpoint> {
  return {
    seeChildCircles: async ({ childId }, { caller }) => whole(await circles.of(caller.personId, childId)),
    allowChild: async (input, { caller }) => {
      allow(await circles.allow(caller.personId, input), 'allowed')
      return DONE
    },
    keepChildOut: async (input, { caller }) => {
      allow(await circles.keepOut(caller.personId, input), 'kept_out')
      return DONE
    },
    seeCircleChildren: async ({ circleId }, { caller }) => whole(await circles.childrenIn(caller.personId, circleId)),

    seeParents: async ({ childId }, { caller }) => whole(await parents.of(caller.personId, childId)),
    askParent: async (input, { caller }) => {
      allow(await parents.ask(caller.personId, input), 'asked')
      return DONE
    },
    takeBackAsking: async (input, { caller }) => {
      allow(await parents.takeBackAsking(caller.personId, input), 'taken_back')
      return DONE
    },
    seeParentRequests: async (_input, { caller }) => whole(await parents.requestsFor(caller.personId)),
    becomeParent: async (input, { caller }) => {
      allow(await parents.become(caller.personId, input), 'agreed')
      return DONE
    },
    stepBack: async (input, { caller }) => {
      allow(await parents.stepBack(caller.personId, input), 'stepped_back')
      return DONE
    },

    seeMyTag: ({ circleId }, { caller }) => tags.see(caller.personId, circleId),
    setMyTag: async (input, { caller }) => orRefused(await tags.set(caller.personId, input)),
    removeMyTag: async ({ circleId }, { caller }) => {
      await tags.remove(caller.personId, circleId)
      return DONE
    },
    takeOutTag: async (input, { caller }) => {
      allow(await tags.takeOut(caller.personId, input), 'taken_out')
      return DONE
    },
  }
}
