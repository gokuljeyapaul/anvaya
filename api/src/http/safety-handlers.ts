import type { Safety } from '../core/safety'
import { allow, DONE, orInvalid, orMissing, orRefused, whole } from './results'
import type { Handlers } from './types'

/** Agreeing, reporting, blocking, and taking things out of a circle. */
export function createSafetyHandlers(safety: Safety, sendsEmail: boolean) {
  const { reports, blocks, takingOut } = safety
  return {
    seeLimits: () => Promise.resolve({ ...safety.limits, ...(sendsEmail && { newPasswordByEmail: true as const }) }),
    seeAgreement: (_input, { caller }) => safety.agreement(caller.personId),
    agree: async (_input, { caller }) => {
      await safety.agree(caller.personId)
      return DONE
    },

    report: async (input, { caller }) => orRefused(await reports.report(caller.personId, input)),
    seeReports: async (paging, { caller }) => orInvalid(await reports.of(caller.personId, paging)),
    takeBackReport: async (input, { caller }) => {
      orMissing((await reports.takeBack(caller.personId, input)) || null)
      return DONE
    },

    seeBlocked: async (_input, { caller }) => whole(await blocks.of(caller.personId)),
    block: async ({ personId }, { caller }) => {
      orMissing((await blocks.block(caller.personId, personId)) || null)
      return DONE
    },
    unblock: async ({ personId }, { caller }) => {
      await blocks.unblock(caller.personId, personId)
      return DONE
    },

    takeOutPost: async ({ circleId, postId }, { caller }) => {
      allow(await takingOut(caller.personId, circleId, { kind: 'post', id: postId }), 'removed')
      return DONE
    },
    takeOutMemory: async ({ circleId, memoryId }, { caller }) => {
      allow(await takingOut(caller.personId, circleId, { kind: 'memory', id: memoryId }), 'removed')
      return DONE
    },
    takeOutStory: async ({ circleId, turnId }, { caller }) => {
      allow(await takingOut(caller.personId, circleId, { kind: 'turn', id: turnId }), 'removed')
      return DONE
    },
  } satisfies Handlers
}
