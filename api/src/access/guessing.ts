import type { PersonId } from '@anvaya/shared'
import { networkLimits } from './counting'
import type { Counting, Limit } from './counting'

/** Wrong tries in a day. A whole family may share one address, and a whole town one that belongs to its phone company. */
const MOST = {
  accountFromAddress: 10,
  account: 90,
  address: 90,
  /** On a phone where somebody came into this account before. What others guess elsewhere doesn't count there. */
  knownPhone: 10,
  /** Apart from passwords, so that wrong links keep nobody behind the same connection from signing in. */
  link: 90,
  /** So few that nobody fills somebody's inbox, and enough in all that strangers can't use them up from one place. */
  resetsForAccountFromAddress: 3,
  resetsForAccount: 20,
  resetsFromAddress: 90,
  /** How often one is told that an email has an account already. */
  takenEmail: 30,
  ownPassword: 10,
  leavingChildView: 10,
  recovery: 10,
} as const

type Kind = keyof typeof MOST

/** Who wants to come in, and from where. */
export interface Knock {
  email: string
  address: string
  /** What names this phone, when somebody came into this very account on it before. */
  phone: string | null
}

/** Stops whoever goes on guessing. It remembers nobody by name or address. */
export function createGuessing(counting: Counting) {
  const one = (kind: Kind, of: string): Limit => ({ kind, of, most: MOST[kind] })
  const from = (kind: Kind, address: string, also?: string) => networkLimits(kind, MOST[kind], address, also)

  /** Only a wrong answer, which is null, counts. */
  const guard = <T>(limits: Limit[], check: () => Promise<T | null>) =>
    counting.within<T | null>(limits, check, (answer) => answer === null)

  /** For something that nobody can guess, however long they try. The right one always works. */
  async function onlyWrong<T>(limits: Limit[], check: () => Promise<T | null>): Promise<T | 'too_many_tries' | null> {
    const answer = await check()
    if (answer !== null) return answer
    return (await counting.take(limits)) === null ? 'too_many_tries' : null
  }

  const ofAccount = (account: string, address: string) => [
    one('account', account),
    ...from('accountFromAddress', address, `/${account}`),
  ]

  return {
    signIn<T>({ email, address, phone }: Knock, check: () => Promise<T | null>) {
      const account = email.toLowerCase()
      if (phone !== null) return guard([one('knownPhone', `${phone}/${account}`)], check)
      return guard([...ofAccount(account, address), ...from('address', address)], check)
    },

    /** Once they have shown in another way who they are, whatever anybody guessed counts for nothing. */
    startAgain(personId: PersonId, knock: Knock | null): Promise<void> {
      const own = one('ownPassword', personId)
      if (!knock) return counting.forget([own])
      const account = knock.email.toLowerCase()
      const here = knock.phone === null ? [] : [one('knownPhone', `${knock.phone}/${account}`)]
      return counting.forget([own, ...ofAccount(account, knock.address), ...here])
    },

    /** For somebody who is signed in, and has to show that it is really them. */
    ownPassword<T>(personId: PersonId, check: () => Promise<T | null>) {
      return guard([one('ownPassword', personId)], check)
    },

    /** Counted apart, because it may be a child who guesses. That never locks the adult out of anything else. */
    leavingChildView<T>(personId: PersonId, check: () => Promise<T | null>) {
      return guard([one('leavingChildView', personId)], check)
    },

    /** For a recovery code, from somebody who isn't signed in. */
    recovery<T>(address: string, check: () => Promise<T | null>) {
      return onlyWrong(from('recovery', address), check)
    },

    /** The same from somebody who is. A wrong one counts like a wrong password of theirs. */
    ownCode<T>(personId: PersonId, check: () => Promise<T | null>) {
      return onlyWrong([one('ownPassword', personId)], check)
    },

    /** For giving an account an email. Null says that it has one already, so this would tell who is here. */
    newEmail<T>(address: string, make: () => Promise<T | null>) {
      return guard(from('takenEmail', address), make)
    },

    /** Every request counts, because each one sends an email. */
    async mayAskForReset(email: string, address: string): Promise<boolean> {
      const account = email.toLowerCase()
      const limits = [
        one('resetsForAccount', account),
        ...from('resetsForAccountFromAddress', address, `/${account}`),
        ...from('resetsFromAddress', address),
      ]
      return (await counting.take(limits)) !== null
    },

    /** After something wrong, such as a private link that is no good. One that is good always opens, and never counts. */
    isOneTooMany: async (address: string): Promise<boolean> => (await counting.take(from('link', address))) === null,
  }
}

export type Guessing = ReturnType<typeof createGuessing>
