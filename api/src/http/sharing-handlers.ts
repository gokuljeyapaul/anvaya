import type { ChangesDoor } from '../core/changes'
import type { SharingDoor } from '../core/sharing'
import { allow, DONE, orMissing } from './results'
import type { Handlers } from './types'

type SharingEndpoint =
  'seePostSharing' | 'sharePost' | 'unsharePost' | 'seeMemorySharing' | 'shareMemory' | 'unshareMemory' | 'seeChanges'

/** Who would see something, the yes to that, taking it back, and what an open screen hears of it all. */
export function createSharingHandlers({
  sharing,
  changes,
}: {
  sharing: SharingDoor
  changes: ChangesDoor
}): Pick<Handlers, SharingEndpoint> {
  const ofPost = (postId: string) => ({ kind: 'post', id: postId }) as const
  const ofMemory = (memoryId: string) => ({ kind: 'memory', id: memoryId }) as const
  return {
    seePostSharing: async ({ postId, circleId }, { caller }) =>
      orMissing(await sharing.see(caller.personId, { ...ofPost(postId), circleId })),
    sharePost: async ({ postId, circleId, mark }, { caller }) => {
      allow(await sharing.share(caller.personId, { ...ofPost(postId), circleId, mark }), 'shared')
      return DONE
    },
    unsharePost: async ({ postId, circleId }) => {
      await sharing.unshare({ ...ofPost(postId), circleId })
      return DONE
    },
    seeMemorySharing: async ({ memoryId, circleId }, { caller }) =>
      orMissing(await sharing.see(caller.personId, { ...ofMemory(memoryId), circleId })),
    shareMemory: async ({ memoryId, circleId, mark }, { caller }) => {
      allow(await sharing.share(caller.personId, { ...ofMemory(memoryId), circleId, mark }), 'shared')
      return DONE
    },
    unshareMemory: async ({ memoryId, circleId }) => {
      await sharing.unshare({ ...ofMemory(memoryId), circleId })
      return DONE
    },
    seeChanges: ({ since }, { caller }) => changes.since(caller.personId, since),
  }
}
