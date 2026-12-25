import type { Children } from '../core/children'
import { AppError } from './app-error'
import { allow, DONE, orMissing, orRefused } from './results'
import type { Handlers } from './types'

/** For the adult first, and then the four things that a phone in a child's hand can do. */
export function createChildrenHandlers({ profiles, shelf, view }: Children): Pick<Handlers, ChildrenEndpoint> {
  return {
    seeChildren: async (_input, { caller }) => ({ children: await profiles.of(caller.personId) }),
    createChild: async (input, { caller }) => orMissing(await profiles.create(caller.personId, input)),
    seeChild: async ({ childId }) => orMissing(await profiles.one(childId)),
    updateChild: async (input) => orMissing(await profiles.update(input)),
    removeChild: async ({ childId }) => {
      await profiles.remove(childId)
      return DONE
    },

    previewForChild: async (input) => orRefused(await shelf.preview(input)),
    seeShelf: async ({ childId }) => ({ stories: await shelf.see(childId) }),
    putOnShelf: async (input) => {
      allow(await shelf.put(input), 'put')
      return DONE
    },
    takeOffShelf: async (input) => {
      await shelf.takeOff(input)
      return DONE
    },

    openChildView: async ({ childId }, { caller, sessionToken }) => {
      allow(await view.open(caller.personId, childId, theirs(sessionToken)), 'opened')
      return DONE
    },
    seeChildView: async (_input, { caller }) => {
      const seen = await view.see(caller)
      if (!seen) throw new AppError('sign_in_required')
      return seen
    },
    seeChildStory: async ({ turnId }, { caller }) => orRefused(await shelf.open(caller.childId, turnId)),
    startLeavingChildView: (_input, { caller }) => view.startLeaving(caller),
    leaveChildView: async (input, { caller, sessionToken }) => {
      allow(await view.leave(caller, theirs(sessionToken), input), 'left')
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
  | 'previewForChild'
  | 'seeShelf'
  | 'putOnShelf'
  | 'takeOffShelf'
  | 'openChildView'
  | 'seeChildView'
  | 'seeChildStory'
  | 'startLeavingChildView'
  | 'leaveChildView'

function theirs(sessionToken: string | null): string {
  if (sessionToken === null) throw new AppError('sign_in_required')
  return sessionToken
}
