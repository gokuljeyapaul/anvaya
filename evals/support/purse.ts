import { spentPaise } from './asked'
import { rupees } from './cost'

/** Not a mistake: there is more to ask, on another day or with more money. */
export class Stopped extends Error {
  override name = 'Stopped'
}

export interface Purse {
  /** Looks at everything spent so far, also in earlier runs. Throws Stopped before going past the limit. */
  allow: (paise: number) => void
  /** Finishes what is paid for, and pays for nothing more. */
  close: (why: string) => void
}

/** Prices are decimals, and those never add up exactly. */
const ROUNDING = 0.000001

export function createPurse(mostPaise: number): Purse {
  let why: string | null = null
  return {
    allow(paise) {
      const spent = spentPaise()
      if (!why && spent + paise > mostPaise + ROUNDING) {
        why = `The next question costs ${rupees(paise)}. With the ${rupees(spent)} spent so far, that is more than ${rupees(mostPaise)}.`
      }
      if (why) throw new Stopped(why)
    },
    close: (reason) => {
      why ??= reason
    },
  }
}
