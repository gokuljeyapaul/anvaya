/** Requests that no journey uses, with the reason. */
export const NEVER_USED: Record<string, string> = {}

/** Requests that no journey is refused, with the reason. */
export const NEVER_REFUSED: Record<string, string> = {
  unblock:
    'It only ends a block of one’s own. For anybody else it changes nothing and says so to nobody, or they would learn who blocked them.',
}
