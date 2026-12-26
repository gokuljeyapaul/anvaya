import type { Refused } from './page'

/** Why a question wasn't sent. It is still there in every case. */
export type AskTrouble =
  | 'offline'
  /** Let them sign in on top of this page, then `send` again. */
  | 'signed_out'
  /** They haven't agreed yet that what they share is checked first. Say it, then `agree`. */
  | 'check_needed'
  /** They made as many private links as one may in a day. Whoever joins can still be asked. */
  | 'too_many_links'
  /** What came through their links is as much as one may keep. Whoever joins can still be asked. */
  | 'links_full'
  | 'too_many_files'
  | 'storage_full'
  | 'too_long'
  | 'said_not_them'
  | 'you_blocked_them'
  /** The story was told meanwhile, or somebody else was asked instead already. */
  | 'not_waiting'
  /** It was for a child who was kept out of that circle since. It stays theirs alone, so they can only ask it anew. */
  | 'kept_back'
  /** In one gathering, people can be asked only so often in a day. */
  | 'asked_enough'
  /** It did arrive, as it was before they changed it. Lead them to the circle, where it is. */
  | 'already_sent'
  /** Not every parent of the child has said yes to that circle: `notAllowed` says whose is missing. */
  | 'child_not_allowed'
  /** The circle is one without children. */
  | 'without_children'
  /** They aren't in that circle any more, or it was sent and deleted since. */
  | 'not_found'
  | 'failed'

const TROUBLE: Partial<Record<Refused, AskTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  check_needed: 'check_needed',
  too_many_tries: 'too_many_links',
  too_many_files: 'too_many_files',
  storage_full: 'links_full',
  too_long_to_share: 'too_long',
  said_not_them: 'said_not_them',
  you_blocked_them: 'you_blocked_them',
  not_waiting: 'not_waiting',
  kept_back: 'kept_back',
  already_sent: 'already_sent',
  not_found: 'not_found',
  child_not_allowed_here: 'child_not_allowed',
  circle_without_children: 'without_children',
}

/** Without a private link, there can't be too many of those. */
export const troubleThere = (error: Refused): AskTrouble =>
  error === 'too_many_tries' ? 'asked_enough' : askTrouble(error)
export const askTrouble = (error: Refused): AskTrouble => TROUBLE[error] ?? 'failed'
/** Here it is their own recordings that fill the room, and not what came through their links. */
export const uploadTrouble = (error: Refused): AskTrouble =>
  error === 'storage_full' ? 'storage_full' : askTrouble(error)
