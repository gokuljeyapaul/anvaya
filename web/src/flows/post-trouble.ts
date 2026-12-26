import type { Refused } from './page'

/** Why something wasn't posted. Everything they wrote, recorded or chose is still there. */
export type PostTrouble =
  | 'offline'
  /** Let them sign in on top of this page, then `send` again. */
  | 'signed_out'
  /** They haven't agreed yet that what they share is checked first. Say it, then `agree`. */
  | 'check_needed'
  /** We can't show a file of this kind. The others are still there. */
  | 'file_refused'
  | 'file_too_big'
  /** A recording or film is longer than one may share. */
  | 'too_long'
  | 'too_many_files'
  | 'storage_full'
  /** By post it has to know where they live: `cityNeeded` says whose city is missing. */
  | 'city_needed'
  /** That day is over, or more than a year away. */
  | 'wrong_day'
  /** It did arrive, as it was before they changed it. Lead them to the circle, where they can correct it. */
  | 'already_sent'
  /** Not every parent of the child has said yes to that circle: `notAllowed` says whose is missing. */
  | 'child_not_allowed'
  /** The circle is one without children. */
  | 'without_children'
  /** They aren't in that circle any more, or it was sent and deleted since. */
  | 'not_found'
  | 'failed'

const TROUBLE: Partial<Record<Refused, PostTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  check_needed: 'check_needed',
  file_type_refused: 'file_refused',
  file_too_big: 'file_too_big',
  too_long_to_share: 'too_long',
  too_many_files: 'too_many_files',
  storage_full: 'storage_full',
  city_needed: 'city_needed',
  already_sent: 'already_sent',
  not_found: 'not_found',
  child_not_allowed_here: 'child_not_allowed',
  circle_without_children: 'without_children',
}
export const postTrouble = (error: Refused): PostTrouble => TROUBLE[error] ?? 'failed'
