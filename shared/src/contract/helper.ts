import { z } from 'zod'
import { endpoints } from '../endpoint'
import { HelperReply, HelperTurn } from '../helper'
import { HelperConversationId } from '../ids'
import { Timestamp } from '../models'
import { Done, none, signedIn } from './parts'

const One = z.object({ conversationId: HelperConversationId })

/** The voice helper. A conversation belongs to one person on one phone, and to anybody else it is `not_found`. */
export const helper = endpoints({
  /** Whether to show the button. Only for someone who has allowed AI. */
  seeHelper: {
    method: 'GET',
    path: '/helper',
    summary: 'See whether there is a voice helper for you',
    tag: 'Voice helper',
    statuses: [200],
    access: signedIn,
    input: none,
    output: z.object({ isThere: z.boolean() }),
  },
  /** Ends the one before it on this phone. */
  startHelper: {
    method: 'POST',
    path: '/helper/conversations',
    summary: 'Start talking with the voice helper',
    tag: 'Voice helper',
    statuses: [201],
    access: signedIn,
    input: none,
    output: HelperReply.extend({ conversationId: HelperConversationId, endsAt: Timestamp }),
  },
  tellHelper: {
    method: 'POST',
    path: '/helper/conversations/:conversationId/turns',
    summary: 'Tell the voice helper something, or answer it',
    tag: 'Voice helper',
    statuses: [200],
    access: signedIn,
    input: One.extend({ turn: HelperTurn }),
    output: HelperReply,
  },
  endHelper: {
    method: 'DELETE',
    path: '/helper/conversations/:conversationId',
    summary: 'Stop talking with the voice helper',
    tag: 'Voice helper',
    statuses: [204],
    access: signedIn,
    input: One,
    output: Done,
  },
})
