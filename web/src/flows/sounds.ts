import type { MediaId } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { Flow } from './held'
import type { Kept } from './looking'
import { createPlayer, whyNoSound } from './player'
import type { PlayerState, Sound } from './player'

export interface SoundsFlow extends Flow<PlayerState> {
  close: () => void
  play: (mediaId: MediaId) => Promise<void>
  quiet: () => void
  kept: Pick<Kept, 'look'>
}

/** The voices in a post, letter or memory. `what` is the id of the file, and only one plays at a time. */
export function createSounds(call: Call, sound: () => Sound): SoundsFlow {
  const player = createPlayer(sound)
  /** What plays may be what was taken away. When nobody can say, it is quiet. */
  async function isStillThere(): Promise<void> {
    const before = player.now()
    if (before.is === 'quiet') return
    const seen = await call('seeMedia', { mediaId: before.what })
    const now = player.now()
    // While it is being made ready there is no address yet.
    const isThere = seen.ok && (seen.data.url !== null || now.is === 'loading')
    if (now.is !== 'quiet' && now.what === before.what && !isThere) player.forget()
  }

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
    kept: {
      look(isLess) {
        if (isLess) void isStillThere()
      },
    },
  }
}
