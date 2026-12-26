import type { EndpointName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

export interface ChildsPhone extends Flow<boolean> {
  /** The same requests. Their answers say whether a child holds this phone. */
  listenIn: (call: Call) => Call
}

const THEIRS = new Set<EndpointName>(['seeChildView', 'seeChildStories', 'seeChildStory', 'startLeavingChildView'])

/** While it is true, only the child's view may be shown, whatever the address is. Also after the page is loaded anew. */
export function createChildsPhone(): ChildsPhone {
  const state = hold(false)
  const set = (isTheirs: boolean) => {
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
      // The profile was removed, or the view was closed from another tab.
      else if (THEIRS.has(name) && result.error === 'sign_in_required') set(false)
      return result
    },
  }
}
