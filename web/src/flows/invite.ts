import type { Circle, CircleId, Language, PersonId, RequestInput } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'

export type InviteTrouble =
  | 'name'
  | 'offline'
  | 'signed_out'
  /** Only somebody who runs the circle can. */
  | 'not_allowed'
  | 'circle_full'
  /** 30 invitations a day. */
  | 'too_many_today'
  | 'failed'

const TROUBLE: Partial<Record<Refused, InviteTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  not_found: 'not_allowed',
  circle_full: 'circle_full',
  too_many_tries: 'too_many_today',
}

export interface NotJoined {
  personId: PersonId
  /** What whoever invites calls them, such as "Appa". */
  name: string
}

export type InviteState =
  | { show: 'loading' }
  | { show: PageTrouble }
  | {
      show: 'form'
      circle: Circle
      /** They have a place here already, and no account. */
      notJoined: NotJoined[]
      sending: boolean
      trouble: InviteTrouble | null
    }
  /** `linkUrl` is shown only now. Null when an email carries it. */
  | { show: 'invited'; circle: Circle; name: string; linkUrl: string | null }

export interface InviteFlow extends Flow<InviteState> {
  open: () => Promise<void>
  /** Somebody new to the circle. Without `callName` they are called by their name. */
  invite: (who: { name: string; callName: string; language: Language }) => Promise<void>
  /** Everything they told already stays theirs. */
  inviteToTheirPlace: (who: NotJoined) => Promise<void>
  another: () => void
}

export function createInvite({ call, circleId }: { call: Call; circleId: CircleId }): InviteFlow {
  const state = hold<InviteState>({ show: 'loading' })

  function showForm(circle: Circle): void {
    const notJoined = circle.members
      .filter(({ joined }) => !joined)
      .map(({ id: personId, name, callName }) => ({ personId, name: callName ?? name }))
    state.set({ show: 'form', circle, notJoined, sending: false, trouble: null })
  }

  async function send(name: string, who: RequestInput<'invite'>['who'] | null): Promise<void> {
    const before = state.now()
    if (before.show !== 'form' || before.sending) return
    state.set({ ...before, sending: who !== null, trouble: who ? null : 'name' })
    if (!who) return
    const invited = await call('invite', { circleId, who })
    state.set(
      invited.ok
        ? { show: 'invited', circle: before.circle, name, linkUrl: invited.data.linkUrl }
        : { ...before, sending: false, trouble: TROUBLE[invited.error] ?? 'failed' },
    )
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      const { show } = state.now()
      if (show === 'form' || show === 'invited') return
      state.set({ show: 'loading' })
      const circle = await call('seeCircle', { circleId })
      if (circle.ok) showForm(circle.data)
      else state.set({ show: troubleWith(circle.error) })
    },
    invite({ name: typed, callName, language }) {
      const name = NewName.safeParse(typed)
      const called = NewName.safeParse(callName.trim() === '' ? typed : callName)
      if (!name.success || !called.success) return send('', null)
      return send(called.data, { kind: 'new', name: name.data, callName: called.data, language })
    },
    inviteToTheirPlace: ({ personId, name }) => send(name, { kind: 'already_here', personId }),
    another() {
      const before = state.now()
      if (before.show === 'invited') showForm(before.circle)
    },
  }
}
