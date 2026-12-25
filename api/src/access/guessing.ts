import type { PersonId } from '@anvaya/shared'
import type { Counting } from './counting'
import { networkOf } from './network'

/** Wrong tries in a day. A whole family may share one address, and a whole town one that belongs to its phone company. */
const MOST = {
  accountFromAddress: 10,
  account: 90,
  address: 90,
  resetsForAccount: 5,
  ownPassword: 10,
  leavingChildView: 10,
  recovery: 10,
  /** Not wrong tries, but how often something was asked of a phone and nobody signed in. It stops a full database. */
  asked: 300,
} as const

interface Limit {
  kind: keyof typeof MOST
  of: string
}

/** Stops whoever goes on guessing. It remembers nobody by name or address. */
export function createGuessing(counting: Counting) {
  const takeTry = (limits: Limit[]) => counting.take(limits.map((limit) => ({ ...limit, most: MOST[limit.kind] })))

  /** Only a wrong answer, which is null, counts. */
  async function guard<T>(limits: Limit[], check: () => Promise<T | null>): Promise<T | null | 'too_many_tries'> {
    const taken = await takeTry(limits)
    if (!taken) return 'too_many_tries'
    let isWrong = false
    try {
      const answer = await check()
      isWrong = answer === null
      return answer
    } finally {
      if (!isWrong) await taken.giveBack()
    }
  }

  return {
    signIn<T>(email: string, address: string, check: () => Promise<T | null>) {
      const [account, network] = [email.toLowerCase(), networkOf(address)]
      const limits: Limit[] = [
        { kind: 'accountFromAddress', of: `${network}/${account}` },
        { kind: 'account', of: account },
        { kind: 'address', of: network },
      ]
      return guard(limits, check)
    },

    /** For somebody who is signed in, and has to show that it is really them. */
    ownPassword<T>(personId: PersonId, check: () => Promise<T | null>) {
      return guard([{ kind: 'ownPassword', of: personId }], check)
    },

    /** Counted apart, because it may be a child who guesses. That never locks the adult out of anything else. */
    leavingChildView<T>(personId: PersonId, check: () => Promise<T | null>) {
      return guard([{ kind: 'leavingChildView', of: personId }], check)
    },

    /** For a recovery code. Once there were too many wrong ones, the right one is refused as well. */
    recovery<T>(address: string, check: () => Promise<T | null>) {
      return guard([{ kind: 'recovery', of: networkOf(address) }], check)
    },

    /** Every challenge counts, because each one is kept until it is answered. */
    mayBeAsked: async (address: string): Promise<boolean> =>
      (await takeTry([{ kind: 'asked', of: networkOf(address) }])) !== null,

    /** Whoever signs in needed their challenge, so a big family or a whole town never runs out. */
    async cameIn(address: string): Promise<void> {
      await counting.giveBack({ kind: 'asked', of: networkOf(address) })
    },

    /** Every request counts, because each one sends an email. */
    async mayAskForReset(email: string, address: string): Promise<boolean> {
      const limits: Limit[] = [
        { kind: 'resetsForAccount', of: email.toLowerCase() },
        { kind: 'address', of: networkOf(address) },
      ]
      return (await takeTry(limits)) !== null
    },

    /** After something wrong, such as a private link that is no good. One that is good always opens, and never counts. */
    isOneTooMany: async (address: string): Promise<boolean> =>
      (await takeTry([{ kind: 'address', of: networkOf(address) }])) === null,
  }
}

export type Guessing = ReturnType<typeof createGuessing>
