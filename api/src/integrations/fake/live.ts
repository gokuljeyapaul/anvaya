import { LIVE } from '@anvaya/shared'
import type { Line, LivePort } from '../live-port'

export interface FakeLine extends Line {
  /** All that came over it. */
  heard: string[]
  /** When, for each. */
  heardAt: number[]
  isOpen: boolean
}

export interface FakeLive extends LivePort {
  lines: FakeLine[]
  /** Set it, and nobody can be reached. */
  isDown: boolean
}

/** Stands in for open screens. A test can't make a real WebSocket out of a `Response`, so 200 stands for 101. */
export function createFakeLive(): FakeLive {
  const live: FakeLive = {
    lines: [],
    isDown: false,
    ring(names) {
      if (live.isDown) return Promise.resolve([...names])
      for (const line of live.lines) {
        if (!line.isOpen || !names.includes(line.name)) continue
        line.heard.push(LIVE.ring)
        line.heardAt.push(Date.now())
      }
      return Promise.resolve([])
    },
    hangUp(name, which) {
      for (const line of live.lines) {
        const isMeant =
          which === 'all' || ('session' in which ? line.session === which.session : line.session !== which.allBut)
        if (line.name === name && isMeant) line.isOpen = false
      }
      return Promise.resolve()
    },
    accept(_, line) {
      live.lines.push({ ...line, heard: [], heardAt: [], isOpen: true })
      return Promise.resolve(new Response(null, { status: 200 }))
    },
  }
  return live
}
