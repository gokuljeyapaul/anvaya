import type { Line, WhichLines } from '../live-port'

/** What stays with a line, also while whoever holds it sleeps. */
export interface Noted extends Omit<Line, 'name'> {
  openedAt: number
  /** How many things came over it in the minute that began at `countedFrom`. */
  said: number
  countedFrom: number
}

/** One WebSocket, as Cloudflare or this machine has it. */
export interface Socket {
  send: (text: string) => void
  close: (code: number) => void
  note: (what: Noted) => void
  noted: () => Noted | null
}

export const MOST_LINES = 10
export const MOST_SAID_A_MINUTE = 20
export const MOST_BYTES = 100

/** All lines of one person. It keeps nothing itself, so it can be made anew whenever something happens. */
export interface Switchboard {
  plug: (socket: Socket, line: Omit<Line, 'name'>) => void
  ring: () => void
  hangUp: (which: WhichLines) => void
  /** Something came from a screen. */
  said: (socket: Socket, message: string | ArrayBuffer) => void
  /** Closes those whose time has come, and says when to look again. Null when none is open. */
  endOld: () => number | null
}

/** Decides everything about lines, for Cloudflare and for this machine alike. NOT BUILT: it does nothing yet. */
export function createSwitchboard(_needs: { open: () => Socket[]; now: () => number }): Switchboard {
  return {
    plug: () => undefined,
    ring: () => undefined,
    hangUp: () => undefined,
    said: () => undefined,
    endOld: () => null,
  }
}
