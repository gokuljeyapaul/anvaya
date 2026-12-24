import type { Output, Thread } from '@anvaya/shared'
import type { Call } from '../api/client'

export type Page =
  | { show: 'home'; home: Output<'home'> }
  | { show: 'thread'; thread: Thread }
  /** `then` is where to go afterwards. */
  | { show: 'sign_in'; then: string }
  /** Says the same thing whether it is someone else's or was never there. */
  | { show: 'nothing_here' }
  | { show: 'try_again' }

export function openPage(_call: Call, _path: string): Promise<Page> {
  return Promise.resolve({ show: 'try_again' })
}
