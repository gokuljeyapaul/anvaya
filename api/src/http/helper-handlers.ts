import type { Helper, Talker } from '../core/helper'
import type { MemberCaller } from '../access/can'
import { AppError } from './app-error'
import { allow, DONE, orRefused } from './results'
import type { Handlers } from './types'

type HelperHandlers = Pick<Handlers, 'seeHelper' | 'startHelper' | 'tellHelper' | 'endHelper'>

/** The only ways to the voice helper. Whoever may not have one is stopped in `talkerIn` and `seeHelper`. */
export function createHelperHandlers(helper: Helper): HelperHandlers {
  return {
    seeHelper: async (_input, { caller }) => ({ isThere: await helper.isThereFor(caller.personId) }),
    startHelper: async (_input, context) => orRefused(await helper.start(talkerIn(context))),
    tellHelper: async (input, context) => orRefused(await helper.tell(talkerIn(context), input)),
    endHelper: async ({ conversationId }, context) => {
      allow(await helper.end(talkerIn(context), conversationId), 'ended')
      return DONE
    },
  }
}

function talkerIn({ caller, sessionToken }: { caller: MemberCaller; sessionToken: string | null }): Talker {
  if (sessionToken === null) throw new AppError('sign_in_required')
  return { personId: caller.personId, sessionToken }
}
