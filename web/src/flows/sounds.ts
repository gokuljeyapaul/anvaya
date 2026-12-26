import type { MediaId } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { Flow } from './held'
import { createPlayer, whyNoSound } from './player'
import type { PlayerState, Sound } from './player'

export interface SoundsFlow extends Flow<PlayerState> {
  close: () => void
  play: (mediaId: MediaId) => Promise<void>
  quiet: () => void
}

/** The voices in a post, letter or memory. `what` is the id of the file, and only one plays at a time. */
export function createSounds(call: Call, sound: () => Sound): SoundsFlow {
  const player = createPlayer(sound)
  return {
    now: player.now,
    watch: player.watch,
    close: player.stop,
    async play(mediaId) {
      await player.play(mediaId, async () => {
        const seen = await call('seeMedia', { mediaId })
        if (!seen.ok) return { why: whyNoSound(seen.error) }
        const { url, status } = seen.data
        return url === null ? { why: status === 'waiting' ? 'still_working' : 'failed' } : { url }
      })
    },
    quiet: player.stop,
  }
}
