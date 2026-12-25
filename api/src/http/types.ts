import type { Contract, EndpointName, Input, Output } from '@anvaya/shared'
import type { Caller, Can, ChildCaller, LinkCaller, MemberCaller } from '../access/can'

interface CallerByAccess {
  anyone: Caller
  link_holder: LinkCaller
  signed_in: MemberCaller
  member: MemberCaller
  child_view: ChildCaller
}

export interface Context<K extends EndpointName> {
  caller: CallerByAccess[Contract[K]['access']['who']]
  sessionToken: string | null
  /** Where on the internet the request came from. Never kept or logged. */
  address: string
  /** Pass null to sign out. */
  setSession: (token: string | null) => void
  /** Says that nothing new was made, because the same was there already. */
  wasThere: () => void
}

export type Handlers = {
  [K in EndpointName]?: (input: Input<K>, context: Context<K>) => Promise<Output<K>>
}

export interface Services {
  webOrigin: string
  identify: (request: Request) => Promise<Caller>
  can: Can
  /** Before a new session's cookie is written. Fails when this phone is in a child's hand by now. */
  takeOver?: (caller: Caller, oldToken: string | null, newToken: string) => Promise<void>
  /** Fails when the database can't be reached. */
  checkDatabase?: () => Promise<unknown>
  /** Receives unexpected errors. Must never log names, words or recordings. */
  report: (error: unknown) => void
}
