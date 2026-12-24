import type { Player } from '../../web/src/listening/play-part'

/** An <audio> element that moves with the test clock. */
export function createFakePlayer(): Player & { playing: boolean; heard: [number, number][] } {
  let position = 0
  let startedAt: number | null = null
  let from = 0
  const now = () => (startedAt === null ? position : position + (Date.now() - startedAt) / 1000)

  return {
    heard: [],
    get playing() {
      return startedAt !== null
    },
    get currentTime() {
      return now()
    },
    set currentTime(seconds) {
      this.pause()
      position = seconds
    },
    play() {
      if (startedAt === null) {
        from = position
        startedAt = Date.now()
      }
      return Promise.resolve()
    },
    pause() {
      if (startedAt === null) return
      const to = now()
      this.heard.push([Math.round(from * 1000), Math.round(to * 1000)])
      position = to
      startedAt = null
    },
  }
}
