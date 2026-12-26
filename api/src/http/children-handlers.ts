import type { ChildId } from '@anvaya/shared'
import type { Lines } from '../core/changes'
import type { Children } from '../core/children'
import type { Timelines } from '../core/timelines'
import { AppError } from './app-error'
import { allow, DONE, orInvalid, orMissing, orRefused, whole } from './results'
import type { Handlers } from './types'

/** For the adult first, and then the five things that a phone in a child's hand can do. */
export function createChildrenHandlers(
  { profiles, parents, shelf, view, phones }: Children,
  timelines: Pick<Timelines, 'postsForChild'>,
  lines: Pick<Lines, 'hangUp'>,
): Pick<Handlers, ChildrenEndpoint> {
  async function seeView(childId: ChildId, session: string) {
    const seen = await view.see(childId, session)
    // The profile has just gone, and this phone's session with it.
    if (!seen) throw new AppError('sign_in_required')
    return seen
  }

  return {
    seeChildren: async (_input, { caller }) => whole(await profiles.of(caller.personId)),
    createChild: async (input, { caller }) => orRefused(await profiles.create(caller.personId, input)),
    seeChild: async ({ childId }, { caller }) => orMissing(await profiles.one(caller.personId, childId)),
    updateChild: async (input, { caller }) => orMissing(await profiles.update(caller.personId, input)),
    removeChild: async (input, { caller }) => {
      allow(await parents.remove(caller.personId, input), 'removed')
      return DONE
    },

    seeChildPosts: async (input, { caller }) => orInvalid(await timelines.postsForChild(caller.personId, input)),

    previewForChild: async (input, { caller }) => orRefused(await shelf.preview(caller.personId, input)),
    seeShelf: async ({ childId }, { caller }) => whole(await shelf.see({ childId, guardianId: caller.personId })),
    putOnShelf: async (input, { caller }) => {
      allow(await shelf.put(caller.personId, input), 'put')
      return DONE
    },
    takeOffShelf: async (input, { caller }) => {
      await shelf.takeOff(caller.personId, input)
      return DONE
    },

    seeChildPhones: async ({ childId }, { caller }) => orMissing(await phones.see(caller.personId, childId)),
    endChildViews: async ({ childId }, { caller }) => {
      await phones.end(caller.personId, childId)
      return DONE
    },
    openChildView: async (input, { caller, sessionToken }) => {
      const session = theirs(sessionToken)
      allow(await view.open(caller.personId, input, session), 'opened')
      await lines.hangUp(caller.personId, { session })
      return seeView(input.childId, session)
    },
    seeChildView: (_input, { caller, sessionToken }) => seeView(caller.childId, theirs(sessionToken)),
    seeChildStories: async (_input, { caller }) => whole(caller.isOver ? [] : await shelf.openOnes(caller)),
    seeChildStory: async ({ turnId }, { caller }) =>
      orRefused(caller.isOver ? 'not_found' : await shelf.open(caller, turnId)),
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
  | 'seeChildPhones'
  | 'endChildViews'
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
