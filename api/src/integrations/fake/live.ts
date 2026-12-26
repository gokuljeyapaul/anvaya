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
  /** Set it, and whoever is asked never answers. */
  isSilent: boolean
}

/** Stands in for open screens. A test can't make a real WebSocket out of a `Response`, so 200 stands for 101. */
export function createFakeLive(): FakeLive {
  async function reached(): Promise<void> {
    if (live.isSilent) await new Promise(() => undefined)
    if (live.isDown) throw new Error('No live line can be reached')
  }
  const live: FakeLive = {
    lines: [],
    isDown: false,
    isSilent: false,
    async ring(name) {
      await reached()
      for (const line of live.lines) {
        if (!line.isOpen || line.name !== name) continue
        line.heard.push(LIVE.ring)
        line.heardAt.push(Date.now())
      }
    },
    async hangUp(name, which) {
      await reached()
      for (const line of live.lines) {
        const isMeant =
          which === 'all' || ('session' in which ? line.session === which.session : line.session !== which.allBut)
        if (line.name === name && isMeant) line.isOpen = false
      }
    },
    async accept(_, line) {
      await reached()
      live.lines.push({ ...line, heard: [], heardAt: [], isOpen: true })
      return new Response(null, { status: 200 })
    },
  }
  return live
}
