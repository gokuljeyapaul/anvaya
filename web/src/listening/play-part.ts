export interface Part {
  startMs: number
  endMs: number
}

/** What we need from an <audio> element. */
export interface Player {
  currentTime: number
  play: () => Promise<void>
  pause: () => void
}

export function createPartPlayer(_player: Player): (part: Part) => Promise<void> {
  return () => Promise.resolve()
}
