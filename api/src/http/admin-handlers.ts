import type { Admins } from '../core/admins'
import type { Passkeys } from '../core/passkeys'
import { AppError } from './app-error'
import { allow, DONE, orInvalid, orMissing, orRefused } from './results'
import type { Handlers } from './types'

/** Disputing, and what the two admins do about it. */
export function createAdminHandlers(
  { sessions, reading, closures, records, ...deciding }: Admins,
  waysIn: Pick<Passkeys['waysIn'], 'proveToBeAdmin'>,
) {
  return {
    dispute: async (input, { caller }) => {
      allow(await deciding.dispute(caller.personId, input), 'disputed')
      return DONE
    },

    startAdmin: async ({ proof }, { caller: { adminId }, address, sessionToken, setAdminSession }) => {
      if (sessionToken === null) throw new AppError('not_found')
      allow(await waysIn.proveToBeAdmin(adminId, proof, address), 'proved')
      setAdminSession(await sessions.start(adminId, sessionToken))
      return DONE
    },
    endAdmin: async (_input, { caller, setAdminSession }) => {
      await sessions.end(caller.adminId)
      setAdminSession(null)
      return DONE
    },

    seeCases: async (paging, { caller }) => orInvalid(await reading.waiting(caller.adminId, paging)),
    seeCase: async ({ caseId }, { caller }) => orMissing(await reading.see(caller.adminId, caseId)),
    lookAtCase: async (input, { caller }) => {
      const seen = await reading.look(caller.adminId, input)
      if (typeof seen === 'string') throw new AppError(seen === 'child_case' ? 'invalid_request' : seen)
      return seen
    },
    askWhoItIs: async (input, { caller }) => orMissing(await reading.whoItIs(caller.adminId, input)),

    takeOrder: async ({ order }, { caller }) => {
      const { id } = orRefused(await deciding.takeOrder(caller.adminId, order))
      return orMissing(await reading.see(caller.adminId, id))
    },
    decideCase: async (input, { caller }) => {
      allow(await deciding.decide(caller.adminId, input), 'decided')
      return DONE
    },
    shutDown: async (input, { caller }) => {
      allow(await closures.shut(caller.adminId, input), 'shut')
      return DONE
    },
    openAgain: async (input, { caller }) => {
      allow(await closures.openAgain(caller.adminId, input), 'open')
      return DONE
    },
    seeRecords: async (paging, { caller }) => orInvalid(await records(caller.adminId, paging)),
  } satisfies Handlers
}
