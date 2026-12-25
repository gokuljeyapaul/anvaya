import type { Caller, ChildCaller, LinkCaller } from '../access/can'
import type { Guessing } from '../access/guessing'
import { addressOf } from '../access/network'
import type { Children } from '../core/children'
import type { Stories } from '../core/stories'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import { linkTokenFrom, sessionTokenFrom } from './session'

export interface IdentifyNeeds {
  identity: Pick<Identity, 'identify'>
  view: Pick<Children['view'], 'on'>
  stories: Pick<Stories, 'openLink'>
  guessing: Pick<Guessing, 'isOneTooMany'>
}

/** Works out who sent a request. */
export function createIdentify({ identity, view, stories, guessing }: IdentifyNeeds) {
  /** Once the profile has gone, or the session is over, this phone is signed out. It never falls back to the adult. */
  async function childOn(sessionToken: string | null): Promise<ChildCaller | 'over' | null> {
    const child = sessionToken === null ? null : await view.on(sessionToken)
    if (child === null || child === 'over') return child
    const adult = await identity.identify(sessionToken)
    return adult.kind === 'member' && adult.personId === child.guardianId ? child : 'over'
  }

  async function holderOf(linkToken: string, request: Request): Promise<LinkCaller> {
    const holder = await stories.openLink(linkToken)
    if (holder) return holder
    throw new AppError((await guessing.isOneTooMany(addressOf(request))) ? 'too_many_tries' : 'link_unusable')
  }

  /**
   * A child's view wins over everything. Then a private link wins over a session, so opening one never acts as whoever
   * is signed in.
   */
  return async (request: Request): Promise<Caller> => {
    const [sessionToken, linkToken] = [sessionTokenFrom(request), linkTokenFrom(request)]
    const child = await childOn(sessionToken)
    if (child !== null && child !== 'over') return child
    if (linkToken !== null) return holderOf(linkToken, request)
    return child === 'over' ? { kind: 'stranger' } : identity.identify(sessionToken)
  }
}
