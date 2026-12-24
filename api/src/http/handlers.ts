import type { Person } from '@anvaya/shared'
import type { Circles } from '../core/circles'
import type { Identity, Session } from '../identity'
import { AppError } from './app-error'
import type { Handlers } from './types'

export interface Modules {
  circles: Circles
  identity: Identity
}

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({ circles, identity }: Modules): Handlers {
  return {
    signUp: async (input, { setSession }) => enter(await identity.signUp(input), setSession),
    signIn: async (input, { setSession }) => enter(await identity.signIn(input), setSession),
    startGoogle: () => identity.startGoogle(),
    finishGoogle: async (input, { setSession }) => enter(await identity.finishGoogle(input), setSession),

    startCircle: (input, { caller }) => circles.start(caller.personId, input),
    seeCircle: ({ circleId }, { caller }) => circles.see(caller.personId, circleId),
  }
}

function enter(session: Session | null, setSession: (token: string) => void): Person {
  if (!session) throw new AppError('wrong_credentials')
  setSession(session.token)
  return session.person
}
