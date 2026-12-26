import { expect } from 'vitest'
import { createSwitchboard } from '../../api/src/integrations/live/switchboard'
import type { Noted, Socket, Switchboard } from '../../api/src/integrations/live/switchboard'

export interface MadeUp extends Socket {
  heard: string[]
  closed: number | null
}

/** The lines of one person, on sockets that are only made up. */
export interface Lines {
  /** Cloudflare lets it sleep and makes it anew, so this does too: nothing may be kept but on the sockets. */
  board: () => Switchboard
  plugs: (session?: string, lastsMs?: number) => MadeUp
  now: () => number
  later: (ms: number) => void
}

export function madeUpLines(): Lines {
  let now = Date.parse('2026-07-01T10:00:00Z')
  const sockets: MadeUp[] = []
  const board = () => {
    return createSwitchboard({ open: () => sockets.filter(({ closed }) => closed === null), now: () => now })
  }
  return {
    board,
    now: () => now,
    later: (ms) => {
      now += ms
    },
    plugs(session = 'phone', lastsMs = 60 * 60_000) {
      let kept: Noted | null = null
      const socket: MadeUp = {
        heard: [],
        closed: null,
        send: (text) => socket.heard.push(text),
        close: (code) => {
          socket.closed = code
        },
        note: (what) => {
          // As small as it has to be where Cloudflare keeps it.
          expect(JSON.stringify(what).length).toBeLessThan(2048)
          kept = structuredClone(what)
        },
        noted: () => kept,
      }
      sockets.push(socket)
      board().plug(socket, { session, endsAt: now + lastsMs })
      return socket
    },
  }
}
