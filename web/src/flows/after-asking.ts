import type { Check, Thread, ThreadId, Turn } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { stopTurn } from './waiting'
import type { Stopped, Stopping } from './waiting'

/** `gone` when it went some other way, such as from another phone. */
export type AfterAsking =
  | {
      is: 'sent'
      /** Of the question itself. Until it is fine, or null, the link opens nothing. */
      check: Check | null
      /** A question for a child waits. Before then nobody learns of it, and the link opens nothing. Null when it is open. */
      opensAt: string | null
      stopping: Stopping
    }
  | { is: 'stopped'; how: Stopped }

export interface AfterAskingFlow extends Flow<AfterAsking> {
  begin: (thread: Thread) => void
  /** Also when the page opens once more. */
  open: () => void
  close: () => void
  stop: () => Promise<void>
}

const CHECKED_MS = 3000
const OPENED_MS = 15_000

/** The question that was just sent: whether it is checked yet, when it opens, and stopping it until then. */
export function createAfterAsking(call: Call): AfterAskingFlow {
  const state = hold<AfterAsking>({ is: 'sent', check: null, opensAt: null, stopping: { is: 'no' } })
  let threadId: ThreadId | null = null
  let question: Turn | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let isOpen = false

  function show({ turns: [first] }: Thread, stopping: Stopping): void {
    question = first ?? null
    state.set({ is: 'sent', check: first?.check ?? null, opensAt: first?.opensAt ?? null, stopping })
  }

  function lookLater(): void {
    clearTimeout(timer)
    const now = state.now()
    if (!isOpen || now.is === 'stopped') return
    const isChecking = now.check?.status === 'checking' || now.check?.status === 'waiting'
    if (isChecking || now.opensAt !== null) timer = setTimeout(() => void look(), isChecking ? CHECKED_MS : OPENED_MS)
  }

  async function look(): Promise<void> {
    if (threadId === null) return
    const seen = await call('seeThread', { threadId })
    const now = state.now()
    // They may have stopped it meanwhile.
    if (now.is === 'stopped') return
    if (seen.ok) show(seen.data, now.stopping)
    else if (seen.error === 'not_found' && now.stopping.is !== 'working') state.set({ is: 'stopped', how: 'gone' })
    lookLater()
  }

  return {
    now: state.now,
    watch: state.watch,
    begin(thread) {
      isOpen = true
      threadId = thread.id
      show(thread, { is: 'no' })
      lookLater()
    },
    open() {
      isOpen = true
      if (threadId !== null) lookLater()
    },
    close() {
      isOpen = false
      clearTimeout(timer)
    },
    async stop() {
      const before = state.now()
      if (before.is === 'stopped' || before.stopping.is === 'working' || before.opensAt === null || !question) return
      state.set({ ...before, stopping: { is: 'working' } })
      const done = await stopTurn(call, question)
      if (done.is === 'stopped') {
        clearTimeout(timer)
        state.set(done)
        return
      }
      state.set({ ...before, stopping: done })
      if (done.why === 'too_late') await look()
      else lookLater()
    },
  }
}
