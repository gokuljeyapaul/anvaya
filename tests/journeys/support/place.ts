import type { Judgement } from '../../support/judge'
import type { Bytes } from '../../support/made/bytes'

/** What a journey needs of the place it happens in. A server at an address can't give all of it. */
export const NEEDS = {
  time: 'days have to go by at once',
  emails: 'emails have to be read (say where the server prints them with --emails <file>)',
  planted: 'something has to be planted that only a server in memory lets us',
  ai: 'AI has work to do, which may cost money (allow it with --with-ai)',
  rehearsal: 'it knows what the made-up AI answers, and this server has a real one',
} as const
export type Need = keyof typeof NEEDS

/**
 * The place, for a journey that said what it needs. In memory everything works, so whoever forgets to say it would
 * only find out at a real server.
 */
export function onlyWithItsNeeds(place: Place, needs: Need[]): Place {
  const only = <Doing extends (...given: never[]) => unknown>(doing: Doing, ...oneOf: Need[]) =>
    ((...given) => {
      if (oneOf.some((need) => needs.includes(need))) return doing(...given)
      throw new Error(`A journey that does this has to say so, with needs: ['${String(oneOf[0])}']`)
    }) as Doing
  const planted = Object.entries(place.planted) as [keyof Planted, (...given: never[]) => void][]
  return {
    ...place,
    emailsTo: only(place.emailsTo, 'emails'),
    daysPass: only(place.daysPass, 'time', 'planted'),
    minutesPass: only(place.minutesPass, 'time', 'planted'),
    nightPasses: only(place.nightPasses, 'time', 'planted'),
    planted: Object.fromEntries(planted.map(([name, plants]) => [name, only(plants, 'planted')])) as unknown as Planted,
  }
}

/** What a test can decide about the world outside. Only in memory. */
export interface Planted {
  /** What the judge says about every story from now on. */
  judges: (says: Judgement) => void
  /** These jobs of the AI fail from now on. */
  breaks: (...jobs: string[]) => void
  /** Everything works again. */
  mends: () => void
  /** What the voice helper will hear, in order. */
  hears: (...words: string[]) => void
  /** Nobody can look at what is shared, and later they can again. */
  stopsChecking: () => void
  checksAgain: () => void
  /** What AI may cost in a day, in paise. */
  allows: (paise: number) => void
  /** Whose accounts the settings name as admins. */
  makesAdmins: (ids: string[]) => void
}

/** An open page's line to us, which only ever says that there is something to ask for. */
export interface PageLine {
  /** Nothing when it was opened. Otherwise the status of the refusal, or 0 where a browser wouldn't learn it. */
  refused: number | null
  /** All that came over it. */
  heard: () => string[]
  isOpen: () => boolean
}

/** Everything around the API: the network, private storage, the post, the clock and the AI. */
export interface Place {
  has: ReadonlySet<Need>
  /** The page that people use. */
  origin: string
  /** Asks the API. `home` is the internet connection somebody uses. */
  ask: (request: Request, home: string) => Promise<Response>
  /** Opens the live line of a page on this website, with the cookies of a phone. */
  line: (cookies: string, home: string, origin?: string) => Promise<PageLine>
  /** What a phone does with an address to send a file to. */
  put: (url: string, file: Bytes, contentType: string) => Promise<void>
  /** What a phone does with an address to play or see one. Null when there is nothing. */
  open: (url: string) => Promise<Uint8Array | null>
  /** Tries until it works, for as long as something may still be going on by itself. */
  eventually: <T>(look: () => Promise<T>) => Promise<T>
  /** Every email to this address, the last one at the end. */
  emailsTo: (address: string) => Promise<string[]>
  daysPass: (days: number) => Promise<void>
  minutesPass: (minutes: number) => Promise<void>
  /** The clean-up of every night. */
  nightPasses: () => Promise<void>
  planted: Planted
  /** Puts all that it knows into one file. Only in memory. */
  keepsIn?: (file: string) => Promise<void>
  /** Throws when something went wrong that nobody was told of. */
  isWell: () => void
}
