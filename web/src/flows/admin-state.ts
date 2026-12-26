import type {
  AdminCase,
  AdminClosure,
  AdminRecord,
  DecisionReason,
  Output,
  PersonId,
  SafetyThing,
} from '@anvaya/shared'
import type { Flow } from './held'
import type { Refused } from './page'

export type AdminTrouble =
  /** The password or passkey that proves it's them. */
  | 'wrong'
  | 'no_passkey'
  | 'too_many_tries'
  /** Somebody has added something, or it is decided or gone. Nothing was decided. They have to look anew. */
  | 'look_again'
  /** There is no account or circle to close, or it is closed for good. */
  | 'not_possible'
  /** They reported it once, or it was made for a child of theirs. */
  | 'not_yours'
  | 'offline'
  | 'failed'

export type Evidence = Output<'lookAtCase'>
export type Whose = Output<'askWhoItIs'>['people']
export type Because = NonNullable<AdminRecord['because']>
export type Closable = AdminClosure['of']

export type AdminState =
  /**
   * For everybody who isn't an admin, signed in or not, and until we know, also when nothing can be reached. Show exactly
   * what an address that isn't there shows.
   */
  | { show: 'nothing_here' }
  /** Only for whoever got to the door before. */
  | { show: 'loading' | 'offline' | 'failed' }
  /** They prove once more who they are. `isOver` when their 15 minutes have ended. */
  | {
      show: 'door'
      provesBy: 'password' | 'passkey'
      isWorking: boolean
      isOver: boolean
      trouble: AdminTrouble | null
    }
  | {
      show: 'cases'
      /** What may be about a child first, then the last one first. */
      cases: AdminCase[]
      hasMore: boolean
      isWorking: boolean
      /** What they decided just now. */
      did: 'open' | 'closed' | null
      trouble: AdminTrouble | null
    }
  | {
      show: 'case'
      one: AdminCase
      /** Null until they tapped to see it. It is only here, and goes with the page. */
      evidence: Evidence | null
      /** Null until they asked, which only a child case or an order allows. */
      whose: Whose | null
      isWorking: boolean
      /** What they did just now about an account, a circle or an order. */
      did: 'shut' | 'asked_for_good' | 'opened_again' | 'took_order' | null
      trouble: AdminTrouble | null
    }
  /** Closing something because an authority has ordered it. */
  | { show: 'order'; isWorking: boolean; trouble: AdminTrouble | null }
  | {
      show: 'records'
      /** What both of them did, the last first. `choose(caseId)` opens what a line is about, to undo a closure too. */
      records: AdminRecord[]
      /** For "you" and "the other". */
      me: PersonId
      hasMore: boolean
      isWorking: boolean
      trouble: AdminTrouble | null
    }
  /** They stopped. Go home. */
  | { show: 'left' }

export interface AdminFlow extends Flow<AdminState> {
  open: () => Promise<void>
  /** Forgets all that was shown. Call it too when the browser puts the page away. */
  close: () => void
  /** With the password while `provesBy` says so. */
  enter: (password?: string) => Promise<void>
  /** Older ones, of what waits or of what was done. */
  more: () => Promise<void>
  choose: (caseId: AdminCase['id']) => Promise<void>
  /** Back to all that waits. */
  back: () => Promise<void>
  /** Each look is written down. For `why: 'child'`, ask once more before, and say so with `mayShowAChild`. */
  look: (mayShowAChild?: boolean) => Promise<void>
  askWhose: (because: Because) => Promise<void>
  /** Letting it be seen needs a look before. A reason is only written down for the two of them. */
  decide: (decision: 'open' | 'closed', reason?: DecisionReason) => Promise<void>
  /**
   * Say before what it does to the family, and ask once more. `good` makes it so only once the other admin asks for the
   * same. Until then it is closed for now.
   */
  shut: (of: Closable, long: 'now' | 'good', reason?: DecisionReason) => Promise<void>
  openAgain: (of: Closable) => Promise<void>
  beginOrder: () => void
  /** `thingAt` reads which one it is. It closes for everybody at once, so ask once more before. */
  takeOrder: (thing: SafetyThing) => Promise<void>
  seeRecords: () => Promise<void>
  leave: () => Promise<void>
}

export type Cases = Extract<AdminState, { show: 'cases' }>
export type One = Extract<AdminState, { show: 'case' }>
export type Door = Extract<AdminState, { show: 'door' }>

export type Records = Extract<AdminState, { show: 'records' }>

const TROUBLE: Partial<Record<Refused, AdminTrouble>> = {
  wrong_credentials: 'wrong',
  too_many_tries: 'too_many_tries',
  look_again: 'look_again',
  not_yours_to_decide: 'not_yours',
  offline: 'offline',
}
export const troubleOf = (error: Refused): AdminTrouble => TROUBLE[error] ?? 'failed'
