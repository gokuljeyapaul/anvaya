import type { Action, PersonId, ThingKind, ThreadId } from '@anvaya/shared'

export interface MemberCaller {
  kind: 'member'
  personId: PersonId
}

/** Holds a private question link. This is not a sign-in. */
export interface LinkCaller {
  kind: 'link'
  personId: PersonId
  threadId: ThreadId
}

export type Caller = MemberCaller | LinkCaller | { kind: 'stranger' }

export interface Thing {
  kind: ThingKind
  id: string
}

export type Can = (caller: Caller, action: Action, thing: Thing) => Promise<boolean>

/** The only privacy check. Says no to everything until each rule arrives with its use case. */
export const can: Can = () => Promise.resolve(false)
