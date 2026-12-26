import { z } from 'zod'
import { Changes } from '../changes'
import { endpoints } from '../endpoint'
import { signedIn } from './parts'

/** What an open screen has to hear. It holds nothing to read: a screen asks for that as it always does. */
export const changes = endpoints({
  /**
   * What this person could see and can't any more, and whether there is anything new, since they last asked. Without
   * `since`, or when that was too long ago, `startAnew` says to clear everything and to ask for it again.
   */
  seeChanges: {
    method: 'GET',
    path: '/me/changes',
    summary: 'See what an open screen has to take away, and whether there is anything new',
    tag: 'Timelines',
    statuses: [200],
    access: signedIn,
    input: z.object({
      /** `next` from the last answer. One that we don't understand counts as too long ago. */
      since: z.string().max(200).optional(),
    }),
    output: Changes,
  },
})
