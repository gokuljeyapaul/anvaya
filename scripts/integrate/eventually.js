import { setTimeout as sleep } from 'node:timers/promises'

/** @param {number} within @param {() => Promise<boolean>} isSo */
export async function eventually(within, isSo) {
  let why = 'It took too long'
  for (const end = Date.now() + within; Date.now() < end; await sleep(200)) {
    try {
      if (await isSo()) return
    } catch (error) {
      why = /** @type {Error} */ (error).message
    }
  }
  throw new Error(why)
}

/**
 * What comes of it, or null when it was stopped before. Then it may go on for a moment, and nobody listens any more.
 *
 * @template T
 * @param {Promise<T>} work
 * @param {AbortSignal | undefined} stop
 * @returns {Promise<T | null>}
 */
export function orStopped(work, stop) {
  if (!stop) return work
  const stopped = /** @type {Promise<null>} */ (
    new Promise((resolve) => {
      if (stop.aborted) resolve(null)
      stop.addEventListener('abort', () => resolve(null), { once: true })
    })
  )
  work.catch(() => {})
  return Promise.race([work, stopped])
}
