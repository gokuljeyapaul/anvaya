import type { Caller } from '../access/can'
import type { Guessing } from '../access/guessing'
import { addressOf } from '../access/network'
import type { Stories } from '../core/stories'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import { linkTokenFrom, sessionTokenFrom } from './session'

export interface IdentifyNeeds {
  identity: Pick<Identity, 'identify'>
  stories: Pick<Stories, 'openLink'>
  guessing: Pick<Guessing, 'isOneTooMany'>
}

/**
 * Works out who sent a request. A child's view wins over everything. Then a private link wins over a session, so
 * opening one never acts as whoever is signed in.
 */
export function createIdentify({ identity, stories, guessing }: IdentifyNeeds) {
  return async (request: Request): Promise<Caller> => {
    const caller = await identity.identify(sessionTokenFrom(request))
    const linkToken = linkTokenFrom(request)
    if (linkToken === null || caller.kind === 'child') return caller

    const holder = await stories.openLink(linkToken)
    if (holder === 'still_working') throw new AppError(holder)
    if (holder) return caller.kind === 'member' ? { ...holder, signedInAs: caller.personId } : holder
    throw new AppError((await guessing.isOneTooMany(addressOf(request))) ? 'too_many_tries' : 'link_unusable')
  }
}
