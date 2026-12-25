/** Which of somebody's lines to end: one phone's, those of every other phone, or all. */
export type WhichLines = { session: string } | { allBut: string } | 'all'

/** One open screen. */
export interface Line {
  /** Whose it is. Made with our own secret, because names like this can end up in a log. */
  name: string
  /** A fingerprint of the session it was opened with. */
  session: string
  /** In milliseconds. By then it is closed, and the screen has to show again who it is. */
  endsAt: number
}

/** Tells open screens to ask again. It never learns what has changed, so nothing about that can get out through it. */
export interface LivePort {
  /** Gives back who couldn't be reached, to try again later. Somebody without an open screen has been reached. */
  ring(names: readonly string[]): Promise<string[]>
  hangUp(name: string, which: WhichLines): Promise<void>
  /** Only for somebody who may. Whoever calls this has checked that. */
  accept(request: Request, line: Line): Promise<Response>
}
