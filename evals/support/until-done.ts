import { AiFailed } from '../../api/src/integrations/ports'

const SECONDS_5 = 5000
/** Ten minutes. */
const MOST_LOOKS = 120

/** The app never waits for a job. Here somebody has to, but only when Sarvam is really asked. */
export async function untilDone<T extends { status: string }>(
  recording: boolean,
  look: () => Promise<T>,
): Promise<Extract<T, { status: 'done' }>> {
  for (let looks = 0; looks < (recording ? MOST_LOOKS : 1); looks += 1) {
    if (recording) await new Promise((resolve) => setTimeout(resolve, SECONDS_5))
    const found = await look().catch((error: unknown) => {
      if (recording && isBusy(error)) return null
      throw error
    })
    if (found && isDone(found)) return found
  }
  throw new Error('Nothing was written in time')
}

const isDone = <T extends { status: string }>(found: T): found is Extract<T, { status: 'done' }> =>
  found.status === 'done'

/** The job is paid for already, so looking again is better than starting again. */
const isBusy = (error: unknown) => error instanceof AiFailed && /^Sarvam(429|5\d\d)$/u.test(error.name)
