import type { PersonId, Thread, ThreadId, TurnId } from '@anvaya/shared'
import type { Call } from '../api/client'

export interface Heard {
  /** What was typed is seen when it is shown, and what was spoken when it has played to its end. */
  look: (me: PersonId, threads: Thread[]) => Promise<void>
  /** A turn has played to its end. */
  played: (me: PersonId, thread: Thread, turnId: TurnId) => Promise<void>
}

/** Tells the backend what is no longer new. */
export function createHeard(call: Call): Heard {
  const played = new Set<TurnId>()
  /** The last turn of a thread when nothing in it was new any more. */
  const readUpTo = new Map<ThreadId, TurnId>()

  const isRead = (me: PersonId, { id, turns, teller }: Thread) => {
    const last = turns.at(-1)
    // A question to them stays new until they have answered it.
    const isTheirTurn = teller.personId === me && !turns.some(({ kind }) => kind === 'story')
    return !last || isTheirTurn || last.id === readUpTo.get(id)
  }

  async function look(me: PersonId, threads: Thread[]): Promise<void> {
    const open = threads.filter((thread) => !isRead(me, thread))
    if (open.length === 0) return
    const news = await call('seeNews', { limit: 50 })
    if (!news.ok) return
    for (const { id: threadId, turns } of open) {
      const unheard = news.data.items.filter((item) => item.threadId === threadId)
      const needsPlaying = (id: TurnId) => !played.has(id) && turns.find((turn) => turn.id === id)?.hasAudio !== false
      if (unheard.some(({ turnId }) => needsPlaying(turnId))) continue
      const last = turns.at(-1)
      if (last) readUpTo.set(threadId, last.id)
      // The first is the last to have reached them.
      const [newest] = unheard
      if (newest) await call('markHeard', { threadId, turnId: newest.turnId })
    }
  }

  return {
    look,
    async played(me, thread, turnId) {
      played.add(turnId)
      const isStory = thread.turns.some(({ id, kind }) => id === turnId && kind === 'story')
      const last = thread.turns.at(-1)
      if (isStory && last) await call('markHeard', { threadId: thread.id, turnId: last.id })
      else await look(me, [thread])
    },
  }
}
