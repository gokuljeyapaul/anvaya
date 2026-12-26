import type { Changes } from '@anvaya/shared'
import { vi } from 'vitest'
import { createKeepUp } from '../../web/src/changes/keep-up'
import type { KeepUp, OnLine } from '../../web/src/changes/keep-up'

const NOTHING_NEW: Changes = { startAnew: false, gone: [], hasNew: false, live: true, next: '', askAgainInSeconds: 5 }

export interface OpenScreen {
  keepUp: KeepUp
  /** What it did to what it shows, in order. */
  did: string[]
  /** What it sent as `since`, each time it asked. */
  asked: (string | undefined)[]
  /** The live line it has now. */
  line: OnLine | null
  /** How often it tried to open one. */
  connected: number
  /** No request gets through, and no line. */
  isOffline: boolean
  /** The next answer has this, and the ones after it nothing. */
  says: Partial<Changes>
  /** Holds an answer back until a test lets go. */
  before: () => Promise<void>
}

/** One screen, open for a while, with a live line. Nothing that it did until then counts. Time is a test's own. */
export async function openScreen({ hasLive = true } = {}): Promise<OpenScreen> {
  vi.useFakeTimers()
  const screen: OpenScreen = {
    keepUp: createKeepUp({
      async ask(since) {
        screen.asked.push(since)
        await screen.before()
        if (screen.isOffline) throw new TypeError('Failed to fetch')
        const said = { ...NOTHING_NEW, live: hasLive, next: `after ${String(screen.asked.length)}`, ...screen.says }
        screen.says = {}
        return said
      },
      connect(on) {
        screen.connected += 1
        if (screen.isOffline)
          setTimeout(() => {
            on.closed(1006)
          }, 10)
        else {
          screen.line = on
          on.opened()
        }
        return () => {
          if (screen.line === on) screen.line = null
        }
      },
      drop: (gone) => screen.did.push(`drop ${gone === 'everything' ? gone : gone.map(({ id }) => id).join(', ')}`),
      look: () => screen.did.push('look'),
      cover: () => screen.did.push('cover'),
      uncover: () => screen.did.push('uncover'),
      rings: () => undefined,
      now: () => Date.now(),
      random: () => 0.5,
    }),
    did: [],
    asked: [],
    line: null,
    connected: 0,
    isOffline: false,
    says: { startAnew: true },
    before: () => Promise.resolve(),
  }
  screen.keepUp.wake()
  await vi.advanceTimersByTimeAsync(100)
  screen.did = []
  return screen
}
