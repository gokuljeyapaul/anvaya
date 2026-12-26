import type { Contract, EndpointName, Input, Output, PersonId } from '@anvaya/shared'
import type { Lines } from '../core/changes'
import type { AdminDoor } from './admin-door'
import type { Caller, Can, ChildCaller, LinkCaller, MemberCaller } from '../access/can'

interface CallerByAccess {
  anyone: Caller
  link_holder: LinkCaller
  invitation_holder: Caller
  invited_member: MemberCaller
  signed_in: MemberCaller
  member: MemberCaller
  child_view: ChildCaller
  admin: AdminCaller
  admin_to_be: AdminCaller
}

/** Known by a session of their own. No rule about a family takes one. */
export interface AdminCaller {
  adminId: PersonId
}

type Who<K extends EndpointName> = Contract[K]['access']['who']

export interface Context<K extends EndpointName> {
  caller: CallerByAccess[Who<K>]
  /** The secret of the invitation they hold. Nobody has looked yet whether it is good. */
  invitation: Who<K> extends 'invitation_holder' | 'invited_member' ? string : string | null
  sessionToken: string | null
  /** Where on the internet the request came from. Never kept or logged. */
  address: string
  /** What this phone keeps since somebody came in on it with a password. It proves nothing about who is asking. */
  phone: string | null
  /** For it to keep from now on. Null changes nothing. */
  setPhone: (phone: string | null) => void
  /** Pass null to sign out. */
  setSession: (token: string | null) => void
  /** The same for an admin's own session, which leaves the other as it is. */
  setAdminSession: (token: string | null) => void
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
  /** Without them, nobody finds anything there. */
  lines?: Lines
  /** Who may know that anything is below `/admin`. Without it, nobody. */
  admins?: AdminDoor
  /** Before a new session's cookie is written. Fails when this phone is in a child's hand by now. */
  takeOver?: (caller: Caller, oldToken: string | null, newToken: string) => Promise<void>
  /** Which release this is. Anybody may know. Without one, it was started from the code. */
  version?: string
  /** Which run of Deploy put it there. Tells two deployments of one release apart. */
  deployment?: string
  /** Fails when the database can't be reached. */
  checkDatabase?: () => Promise<unknown>
  /** Receives unexpected errors. Must never log names, words or recordings. */
  report: (error: unknown) => void
}
