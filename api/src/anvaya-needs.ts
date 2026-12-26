import type { NewAccountsMax } from './access/new-accounts'
import type { Keep } from './core/housekeeping'
import type { TaleOnShelf } from './core/tales'
import type { MediaSettings } from './media-limits'
import type {
  AiPorts,
  CopiesPort,
  DatabasePort,
  EmailPort,
  FilesPort,
  LivePort,
  SafetyPort,
  SignInPort,
} from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
  ai: AiPorts
  /** Looks at whatever others may see, before they do. */
  safety: SafetyPort
  /** Smaller pictures and stills of films, for that look. */
  copies: CopiesPort
  /** Null when nobody sends any. */
  email: EmailPort | null
  /** Tells open screens to ask again. Without it, they ask every few seconds. */
  live?: LivePort | null
}

export interface Settings extends NewAccountsMax, MediaSettings {
  webOrigin: string
  report: (error: unknown) => void
  /** What links and the counting of guesses are made with: 32 random bytes or more, in base64. */
  linkSecret: string
  dailyLimitPaise: number
  /** How much of it one person may use. */
  dailySharePaise?: number
  /** What looking at what is shared may cost in a day, for everybody and for one person. Apart from `dailyLimitPaise`. */
  safetyDailyLimitPaise?: number
  safetyPersonDailyPaise?: number
  /** How long an answer waits for that look before it says that something is still being checked. */
  safetyWaitMs?: number
  /** For how many minutes something waits before others see it, when it was private or is for a child. */
  shareWaitMinutes?: number
  /** How long an open screen waits before it asks again what has changed. */
  askAgainSeconds?: number
  /** How long a recording or film may be: in a post, letter, question or reply, and in a story told as an answer. */
  messageMostSeconds?: number
  storyMostSeconds?: number
  /** The site that passkeys belong to, and who may use them. Our own website, when nothing is said. */
  passkeySiteId?: string
  passkeyOrigins?: string[]
  /** How many people a circle holds, and how many of them can be core members. */
  circlePeopleMax?: number
  circleCoreMax?: number
  /** How many circles one person can be in. */
  circlesPerPersonMax?: number
  /** How many things one person can say to the voice helper in a day. */
  helperDailyMax?: number
  /** How far a letter by post gets in a day, and how many days it takes at most. */
  letterKmADay?: number
  letterDaysMax?: number
  /** What stands on our shelf, to be read aloud. Our own tales unless a test brings others. */
  tales?: TaleOnShelf[]
  /** For how many days things are kept, or `never` cleared. Each has a length of its own to start with. */
  keep?: Partial<Keep>
  /** Lets work go on after the answer has been sent. */
  background: (work: Promise<void>) => void
  /** What time it is. Everything about letters asks this. */
  now?: () => Date
}
