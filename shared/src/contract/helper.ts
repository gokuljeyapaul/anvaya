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
    access: signedIn,
    input: none,
    output: z.object({ isThere: z.boolean() }),
  },
  /** Ends the one before it on this phone. */
  startHelper: {
    method: 'POST',
    path: '/helper/conversations',
    access: signedIn,
    input: none,
    output: HelperReply.extend({ conversationId: HelperConversationId, endsAt: Timestamp }),
  },
  tellHelper: {
    method: 'POST',
    path: '/helper/conversations/:conversationId/turns',
    access: signedIn,
    input: One.extend({ turn: HelperTurn }),
    output: HelperReply,
  },
  endHelper: {
    method: 'DELETE',
    path: '/helper/conversations/:conversationId',
    access: signedIn,
    input: One,
    output: Done,
  },
})
