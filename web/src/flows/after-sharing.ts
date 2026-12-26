import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import { createSharing, isBeingChecked } from './sharing'
import type { Shared } from './sharing'
import { stoppedAs } from './waiting'
import type { Stopping } from './waiting'

const CHECKED_MS = 3000
const OPENED_MS = 15_000

export interface AfterSharing extends Flow<Shared[]> {
  begin: (things: Shared[]) => void
  close: () => void
  stop: (id: string) => Promise<void>
}

/** What was just shared: whether it is checked yet, when it opens, and stopping it until then. */
export function createAfterSharing(call: Call): AfterSharing {
  const sharing = createSharing(call)
  const state = hold<Shared[]>([])
  let timer: ReturnType<typeof setTimeout> | undefined
  let isOpen = false

  const change = (id: string, more: { stopping: Stopping } & Partial<Pick<Shared, 'waits'>>) => {
    state.set(state.now().map((one) => (one.id === id ? { ...one, ...more } : one)))
  }
  const isDone = ({ stopping }: Shared) => stopping.is === 'working' || stopping.is === 'stopped'

  function lookLater(): void {
    clearTimeout(timer)
    const left = state.now().filter((one) => !isDone(one))
    const isWaiting = left.some(({ waits }) => waits.length > 0)
    if (!isOpen || (!isWaiting && !left.some(isBeingChecked))) return
    timer = setTimeout(() => void look(), left.some(isBeingChecked) ? CHECKED_MS : OPENED_MS)
  }

  async function look(): Promise<void> {
    const asked = state.now().filter((one) => !isDone(one) && (isBeingChecked(one) || one.waits.length > 0))
    const seen = new Map((await Promise.all(asked.map((one) => sharing.lookAgain(one)))).map((one) => [one.id, one]))
    if (!isOpen) return
    // They may have stopped one meanwhile.
    state.set(state.now().map((one) => (isDone(one) ? one : { ...(seen.get(one.id) ?? one), stopping: one.stopping })))
    lookLater()
  }

  return {
    now: state.now,
    watch: state.watch,
    begin(things) {
      isOpen = true
      state.set(things)
      lookLater()
    },
    close() {
      isOpen = false
      clearTimeout(timer)
    },
    async stop(id) {
      const one = state.now().find((thing) => thing.id === id)
      const [first] = one?.waits.map(({ opensAt }) => opensAt).toSorted() ?? []
      if (!one || !first || isDone(one)) return
      change(id, { stopping: { is: 'working' } })
      const done = await sharing.stop(one)
      // It was gone already.
      if (done.ok || done.error === 'not_found')
        change(id, { waits: [], stopping: { is: 'stopped', how: stoppedAs(first) } })
      else {
        const why = done.error === 'letter_landed' ? 'too_late' : troubleWith(done.error)
        change(id, { stopping: { is: 'refused', why } })
      }
      lookLater()
    },
  }
}
