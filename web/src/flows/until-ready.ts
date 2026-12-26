export interface Waiting<T> {
  /** Whether it is still being made ready. */
  isNotYet: (answer: T) => boolean
  /** Whether anybody still waits for it. */
  goesOn: () => boolean
  /** To say that it is being made ready. */
  notYet: () => void
}

const LOOK_AGAIN_MS = 2000
const MOST_LOOKS = 60

/** Asks again by itself, for about 2 minutes, and gives back the last answer. Null when nobody waits any more. */
export async function untilReady<T>(
  ask: () => Promise<T>,
  { isNotYet, goesOn, notYet }: Waiting<T>,
): Promise<T | null> {
  for (let look = 1; ; look += 1) {
    const answer = await ask()
    if (!goesOn()) return null
    if (!isNotYet(answer) || look === MOST_LOOKS) return answer
    notYet()
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
    if (!goesOn()) return null
  }
}

export const isStillWorking = (answer: { ok: true } | { ok: false; error: string }): boolean =>
  !answer.ok && answer.error === 'still_working'
