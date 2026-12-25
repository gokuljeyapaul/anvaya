import type { Caller } from '../access/can'
import type { Children } from '../core/children'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import type { Services } from './types'

export interface TakeOverNeeds {
  identity: Pick<Identity, 'signOut'>
  view: Pick<Children['view'], 'replace'>
}

/**
 * Whoever signs in on a phone that is signed in already gets a new session in place of the old one. The old one ends
 * first, and can't become a child's view any more. If it is one by now, the new one ends instead, so signing in late
 * never frees a child's phone.
 */
export function createTakeOver({ identity, view }: TakeOverNeeds): NonNullable<Services['takeOver']> {
  return async (caller, oldToken, newToken) => {
    const owner = ownerOf(caller)
    if (oldToken === null || owner === null) return
    const replaced = await view.replace(owner, oldToken)
    await identity.signOut(replaced === 'replaced' ? oldToken : newToken)
    if (replaced !== 'replaced') throw new AppError(replaced)
  }
}

/** Whose session the request came with. A session that was over already can't become a child's view. */
function ownerOf(caller: Caller) {
  if (caller.kind === 'member') return caller.personId
  return caller.kind === 'link' ? (caller.signedInAs ?? null) : null
}
