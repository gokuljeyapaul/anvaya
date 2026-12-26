import type { Circle, CircleId, NewTag, PersonId, RequestInput } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { newcomerTrouble, readNewcomer } from './newcomer'
import type { Newcomer, NewcomerTrouble } from './newcomer'
import { troubleWith } from './page'
import type { PageTrouble } from './page'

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
      trouble: NewcomerTrouble | null
    }
  /** `linkUrl` is shown only now. Null when an email carries it. */
  | { show: 'invited'; circle: Circle; name: string; linkUrl: string | null }

export interface InviteFlow extends Flow<InviteState> {
  open: () => Promise<void>
  /** Somebody new to the circle. `tag`: who they are there. Only they see that, and only their own yes makes it theirs. */
  invite: (who: Newcomer, tag?: NewTag) => Promise<void>
  /** Everything they told already stays theirs. */
  inviteToTheirPlace: (who: NotJoined, tag?: NewTag) => Promise<void>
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
        : { ...before, sending: false, trouble: newcomerTrouble(invited.error) },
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
    invite(typed, tag) {
      const newcomer = readNewcomer(typed)
      return newcomer ? send(newcomer.callName, { kind: 'new', ...newcomer, ...(tag && { tag }) }) : send('', null)
    },
    inviteToTheirPlace: ({ personId, name }, tag) =>
      send(name, { kind: 'already_here', personId, ...(tag && { tag }) }),
    another() {
      const before = state.now()
      if (before.show === 'invited') showForm(before.circle)
    },
  }
}
