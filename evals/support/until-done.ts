import { AiFailed } from '../../api/src/integrations/ports'

/** A rehearsal doesn't wait. */
export const PACE = { ms: 5000 }
/** Ten minutes. */
const MOST_LOOKS = 120
/** One minute without a single good answer. The job is saved, so the next run can look again. */
const MOST_TROUBLE = 12

export const pause = () => new Promise((resolve) => setTimeout(resolve, PACE.ms))

/**
 * The app never waits for a job. Here somebody has to, but only when Sarvam is really asked.
 * The job is paid for already, so while looking, which is free, trouble on the way is forgiven for a while.
 */
export async function untilDone<T extends { status: string }>(
  recording: boolean,
  look: () => Promise<T>,
): Promise<Extract<T, { status: 'done' }>> {
  let trouble = 0
  for (let looks = 0; looks < (recording ? MOST_LOOKS : 1); looks += 1) {
    if (recording) await pause()
    const found = await look().catch((error: unknown) => {
      trouble += 1
      if (recording && trouble < MOST_TROUBLE && isOnTheWay(error)) return null
      throw error
    })
    if (found) trouble = 0
    if (found && isDone(found)) return found
  }
  throw new Error('Nothing was written in time. Run the same command again to go on looking')
}

const isDone = <T extends { status: string }>(found: T): found is Extract<T, { status: 'done' }> =>
  found.status === 'done'

/** The connection dropped, nobody answered in time, or a server was busy or sent an error page. Not a bug of ours. */
function isOnTheWay(error: unknown): boolean {
  if (error instanceof AiFailed) return /^(Sarvam(Storage)?(408|429|5\d\d)|SarvamStorage403)$/u.test(error.name)
  if (!(error instanceof Error)) return false
  return (
    ['TimeoutError', 'AbortError'].includes(error.name) ||
    (error instanceof TypeError && 'cause' in error) ||
    error.message === 'fetch failed'
  )
}
