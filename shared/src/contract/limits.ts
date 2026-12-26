import { z } from 'zod'
import { endpoints } from '../endpoint'
import { anyone, none } from './parts'

const Seconds = z.int().min(1)

/** For every screen that records, also the one behind a private link. */
export const limits = endpoints({
  /** These grow with time, so a screen asks for them, shows the time left, and stops by itself. */
  seeLimits: {
    method: 'GET',
    path: '/limits',
    summary: 'See how long a recording or film may be',
    tag: 'Media',
    statuses: [200],
    access: anyone,
    input: none,
    /** The first is for a post, a letter, a question and a reply. The other is for a story told as an answer. */
    output: z.object({ messageSeconds: Seconds, storySeconds: Seconds }),
  },
})
