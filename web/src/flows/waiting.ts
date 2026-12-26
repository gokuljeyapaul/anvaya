import type { Turn } from '@anvaya/shared'
import type { Call } from '../api/client'
import { troubleWith } from './page'
import type { PageTrouble } from './page'

/**
 * What became of something that was stopped or taken away. `unseen`: it never opened there, so nobody saw it there.
 * `taken_back`: it may just have opened. `gone`: others could see it, and now nobody there can.
 */
export type Stopped = 'unseen' | 'taken_back' | 'gone'
/** `too_late`: it has opened, or landed. */
export type StopTrouble = 'too_late' | PageTrouble
type Done = { is: 'stopped'; how: Stopped } | { is: 'refused'; why: StopTrouble }
export type Stopping = { is: 'no' | 'working' } | Done

/** Closer than this, the clock of the phone and that of the backend may not agree. */
const SURE_MS = 10_000

/** Ask it only once the answer is there. */
export function stoppedAs(opensAt: string | null | undefined): Stopped {
  if (!opensAt) return 'gone'
  return new Date(opensAt).getTime() - Date.now() > SURE_MS ? 'unseen' : 'taken_back'
}

/** For whoever asked it, while it has an `opensAt`. */
export async function stopTurn(call: Call, { id: turnId, opensAt }: Pick<Turn, 'id' | 'opensAt'>): Promise<Done> {
  const done = await call('deleteTurn', { turnId })
  if (done.ok) return { is: 'stopped', how: stoppedAs(opensAt) }
  return { is: 'refused', why: done.error === 'not_found' ? 'too_late' : troubleWith(done.error) }
}
