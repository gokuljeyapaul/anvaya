import { LINE_CLOSED, LIVE } from '@anvaya/shared'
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
const MINUTE = 60_000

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

/** Decides everything about lines, for Cloudflare and for this machine alike. */
export function createSwitchboard({ open, now }: { open: () => Socket[]; now: () => number }): Switchboard {
  const lines = () =>
    open().flatMap((socket) => {
      const noted = socket.noted()
      return noted ? [{ socket, noted }] : []
    })

  function endOld(): number | null {
    for (const { socket, noted } of lines()) if (noted.endsAt <= now()) close(socket, LINE_CLOSED.again)
    const left = lines().map(({ noted }) => noted.endsAt)
    return left.length > 0 ? Math.min(...left) : null
  }

  return {
    endOld,

    plug(socket, { session, endsAt }) {
      socket.note({ session, endsAt, openedAt: now(), said: 0, countedFrom: now() })
      const oldestFirst = lines().sort((one, other) => one.noted.openedAt - other.noted.openedAt)
      for (const { socket: old } of oldestFirst.slice(0, -MOST_LINES)) close(old, LINE_CLOSED.again)
    },

    ring() {
      endOld()
      for (const { socket } of lines()) say(socket, LIVE.ring)
    },

    hangUp(which) {
      for (const { socket, noted } of lines()) {
        if (isMeant(which, noted.session)) close(socket, LINE_CLOSED.signedOut)
      }
    },

    said(socket, message) {
      const noted = socket.noted()
      if (!noted) return
      const isNewMinute = now() - noted.countedFrom >= MINUTE
      const count = isNewMinute ? { said: 1, countedFrom: now() } : { said: noted.said + 1 }
      if (bytesIn(message) > MOST_BYTES || count.said > MOST_SAID_A_MINUTE) {
        close(socket, LINE_CLOSED.tooMuch)
        return
      }
      socket.note({ ...noted, ...count })
      // Cloudflare answers this one itself, without waking us.
      if (message === LIVE.ping) say(socket, LIVE.pong)
    },
  }
}

function isMeant(which: WhichLines, session: string): boolean {
  if (which === 'all') return true
  return 'session' in which ? session === which.session : session !== which.allBut
}

const bytesIn = (message: string | ArrayBuffer) =>
  typeof message === 'string' ? new TextEncoder().encode(message).length : message.byteLength

/** One that is broken already tells us so in its own time, and never stops the others. */
function say(socket: Socket, text: string): void {
  try {
    socket.send(text)
  } catch {
    close(socket, LINE_CLOSED.again)
  }
}

function close(socket: Socket, code: number): void {
  try {
    socket.close(code)
  } catch {
    // It is closed.
  }
}
