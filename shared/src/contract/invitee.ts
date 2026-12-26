import { z } from 'zod'
import { PersonId } from '../ids'
import { Language, NewName } from '../models'
import { NewTag } from '../tag'

/** Someone without an account, by their name and by what the person adding them calls them. */
export const Newcomer = z.object({ name: NewName, callName: NewName, language: Language })

/** What whoever invites them would say. Only they see it, and only they can make it theirs. */
const Suggested = { tag: NewTag.optional() }
/** Someone already in the circle without a login, such as Appa, or someone new to it. */
export const Invitee = z.union([
  z.object({ kind: z.literal('already_here'), personId: PersonId, ...Suggested }),
  Newcomer.extend({ kind: z.literal('new'), ...Suggested }),
])
