import type { ChildId } from '@anvaya/shared'
import type { Lines } from '../core/changes'
import type { Children } from '../core/children'
import type { Timelines } from '../core/timelines'
import { AppError } from './app-error'
import { allow, DONE, orInvalid, orMissing, orRefused, whole } from './results'
import type { Handlers } from './types'

/** For the adult first, and then the five things that a phone in a child's hand can do. */
export function createChildrenHandlers(
  { profiles, shelf, view }: Children,
  timelines: Pick<Timelines, 'postsForChild'>,
  lines: Pick<Lines, 'hangUp'>,
): Pick<Handlers, ChildrenEndpoint> {
  async function seeView(childId: ChildId) {
    const seen = await view.see(childId)
    // The profile has just gone, and this phone's session with it.
    if (!seen) throw new AppError('sign_in_required')
    return seen
  }

  return {
    seeChildren: async (_input, { caller }) => whole(await profiles.of(caller.personId)),
    createChild: async (input, { caller }) => orRefused(await profiles.create(caller.personId, input)),
    seeChild: async ({ childId }) => orMissing(await profiles.one(childId)),
    updateChild: async (input) => orMissing(await profiles.update(input)),
    removeChild: async ({ childId }) => {
      await profiles.remove(childId)
      return DONE
    },

    seeChildPosts: async (input, { caller }) => orInvalid(await timelines.postsForChild(caller.personId, input)),

    previewForChild: async (input) => orRefused(await shelf.preview(input)),
    seeShelf: async ({ childId }) => whole(await shelf.see(childId)),
    putOnShelf: async (input) => {
      allow(await shelf.put(input), 'put')
      return DONE
    },
    takeOffShelf: async (input) => {
      await shelf.takeOff(input)
      return DONE
    },

    openChildView: async ({ childId }, { caller, sessionToken }) => {
      const session = theirs(sessionToken)
      allow(await view.open(caller.personId, childId, session), 'opened')
      await lines.hangUp(caller.personId, { session })
      return seeView(childId)
    },
    seeChildView: (_input, { caller }) => seeView(caller.childId),
    seeChildStories: async (_input, { caller }) => whole(await shelf.openOnes(caller.childId)),
    seeChildStory: async ({ turnId }, { caller }) => orRefused(await shelf.open(caller.childId, turnId)),
    startLeavingChildView: (_input, { caller }) => view.startLeaving(caller),
    leaveChildView: async (input, { caller, sessionToken, address }) => {
      allow(await view.leave(caller, theirs(sessionToken), input, address), 'left')
      return DONE
    },
  }
}

type ChildrenEndpoint =
  | 'seeChildren'
  | 'createChild'
  | 'seeChild'
  | 'updateChild'
  | 'removeChild'
  | 'seeChildPosts'
  | 'previewForChild'
  | 'seeShelf'
  | 'putOnShelf'
  | 'takeOffShelf'
  | 'openChildView'
  | 'seeChildView'
  | 'seeChildStories'
  | 'seeChildStory'
  | 'startLeavingChildView'
  | 'leaveChildView'

function theirs(sessionToken: string | null): string {
  if (sessionToken === null) throw new AppError('sign_in_required')
  return sessionToken
}
