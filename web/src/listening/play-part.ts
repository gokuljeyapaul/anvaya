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

/** The browser's own time updates are up to a quarter of a second apart, which would play into the next word. */
const CHECK_EVERY_MS = 20

/** Plays one part of a recording, such as a tapped word. A new tap replaces the last one. */
export function createPartPlayer(player: Player): (part: Part) => Promise<void> {
  let watching: ReturnType<typeof setInterval> | undefined

  return async ({ startMs, endMs }) => {
    clearInterval(watching)
    player.pause()
    player.currentTime = startMs / 1000
    watching = setInterval(() => {
      if (player.currentTime * 1000 < endMs) return
      player.pause()
      clearInterval(watching)
    }, CHECK_EVERY_MS)
    try {
      await player.play()
    } catch (error) {
      clearInterval(watching)
      throw error
    }
  }
}
