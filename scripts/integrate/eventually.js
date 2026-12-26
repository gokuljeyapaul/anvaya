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
