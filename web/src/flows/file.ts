import type { MediaId } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Kept } from './looking'
import type { Refused } from './page'

/** `waiting`: it is being made ready. `gone`: it was refused, held or deleted. After `offline` and `failed`, `open()` tries again. */
export type FileState = { is: 'loading' | 'waiting' | 'gone' | 'offline' | 'failed' } | { is: 'ready'; url: string }

export interface FileFlow extends Flow<FileState> {
  open: () => Promise<void>
  close: () => void
  /** For `onError` of an <img> or <video>: its address lasts only for minutes. */
  broken: () => Promise<void>
  kept: Pick<Kept, 'look'>
}

const LOOK_AGAIN_MS = 3000
const TRY_AGAIN_MS = 10_000

function whyNot(error: Refused): 'gone' | 'offline' | 'failed' {
  if (error === 'not_found') return 'gone'
  return error === 'offline' ? 'offline' : 'failed'
}

/** A picture or a film to look at. A voice has `createSounds`. */
export function createFile(call: Call, mediaId: MediaId): FileFlow {
  const state = hold<FileState>({ is: 'loading' })
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0
  let brokenAt: string | null = null

  async function look(): Promise<void> {
    clearTimeout(timer)
    const mine = (latest += 1)
    const seen = await call('seeMedia', { mediaId })
    if (mine !== latest) return
    if (!seen.ok) {
      state.set({ is: whyNot(seen.error) })
      return
    }
    const { status, url } = seen.data
    if (url !== null) state.set({ is: 'ready', url })
    else state.set({ is: status === 'refused' ? 'gone' : 'waiting' })
    if (state.now().is === 'waiting') timer = setTimeout(() => void look(), LOOK_AGAIN_MS)
  }

  /** Its new address isn't used, or a picture that may stay would load again. */
  async function isStillThere(): Promise<void> {
    const mine = (latest += 1)
    const seen = await call('seeMedia', { mediaId })
    if (mine !== latest || (seen.ok && seen.data.url !== null)) return
    state.set({ is: seen.ok ? 'gone' : whyNot(seen.error) })
    if (state.now().is === 'offline') timer = setTimeout(() => void look(), TRY_AGAIN_MS)
  }

  return {
    kept: {
      look(isLess) {
        const { is } = state.now()
        if (isLess && is === 'ready') void isStillThere()
        else if (is === 'offline') void look()
      },
    },
    now: state.now,
    watch: state.watch,
    async open() {
      brokenAt = null
      if (state.now().is !== 'ready') await look()
    },
    close() {
      latest += 1
      clearTimeout(timer)
    },
    async broken() {
      const before = state.now()
      if (before.is !== 'ready') return
      // A new address didn't help, so this phone can't show it.
      if (brokenAt !== null) {
        state.set({ is: 'failed' })
        return
      }
      brokenAt = before.url
      await look()
    },
  }
}
