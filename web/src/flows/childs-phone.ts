import type { EndpointName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

export interface ChildsPhone extends Flow<boolean> {
  /** The same requests. Their answers say whether a child holds this phone. */
  listenIn: (call: Call) => Call
}

type Kept = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const NAME = 'anvaya.a-child-holds-this'

/** Some phones keep nothing, and then only the backend knows. */
function mayFail<T>(does: () => T, otherwise: T): T {
  try {
    return does()
  } catch {
    return otherwise
  }
}

const THEIRS = new Set<EndpointName>([
  'seeChildView',
  'seeChildStories',
  'seeChildStory',
  'startLeavingChildView',
  'leaveChildView',
])

/**
 * While it is true, only the child's view may be shown, whatever the address is. The phone remembers it, because a page
 * like the one for signing up asks nothing of the backend, which would refuse everything else.
 */
export function createChildsPhone(kept: Kept): ChildsPhone {
  const state = hold(mayFail(() => kept.getItem(NAME) !== null, false))
  const set = (isTheirs: boolean) => {
    mayFail(() => {
      if (isTheirs) kept.setItem(NAME, 'yes')
      else kept.removeItem(NAME)
    }, undefined)
    if (state.now() !== isTheirs) state.set(isTheirs)
  }
  return {
    now: state.now,
    watch: state.watch,
    listenIn: (call) => async (name, input) => {
      const result = await call(name, input)
      if (result.ok) {
        if (name === 'openChildView') set(true)
        if (name === 'leaveChildView') set(false)
      } else if (result.error === 'child_view_open') set(true)
      // The profile was removed, the view was closed from another tab, or another phone signed this one out.
      else if (THEIRS.has(name) && result.error === 'sign_in_required') set(false)
      return result
    },
  }
}
