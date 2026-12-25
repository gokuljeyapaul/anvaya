import type { Counting, Limit } from './counting'
import { networkOf } from './network'

/** A big family that joins in one evening fits. */
const FROM_ONE_NETWORK = 10
export const NEW_ACCOUNTS_DAILY_MAX = 200

/** Somebody who was invited counts as well, but is never turned away because others came. */
type Comes = 'alone' | 'invited'

/** Stops a program from making accounts without end. Closing one gives no place back. */
export function createNewAccounts(counting: Counting, dailyMax: number) {
  function limitsFor(address: string, comes: Comes): Limit[] {
    const ofTheDay = { kind: 'newAccount', of: 'anyone', most: comes === 'invited' ? Infinity : dailyMax }
    // On this machine nobody has an address. Cloudflare always gives one, so there it can't be left out.
    if (address === '') return [ofTheDay]
    return [ofTheDay, { kind: 'newAccountFromNetwork', of: networkOf(address), most: FROM_ONE_NETWORK }]
  }

  return {
    /** Asked before a phone keeps a passkey that would open nothing. */
    mayStart: async (address: string, comes: Comes): Promise<boolean> =>
      !(await counting.isReached(limitsFor(address, comes))),

    /** Only an account that was really made counts. Null, or a word for why there is none, gives the place back. */
    async make<T>(address: string, comes: Comes, work: () => Promise<T>): Promise<T | 'too_many_tries'> {
      const taken = await counting.take(limitsFor(address, comes))
      if (!taken) return 'too_many_tries'
      let isMade = false
      try {
        const made = await work()
        isMade = typeof made === 'object' && made !== null
        return made
      } finally {
        if (!isMade) await taken.giveBack()
      }
    },
  }
}

export type NewAccounts = ReturnType<typeof createNewAccounts>
