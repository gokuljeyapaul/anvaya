import type { KnownPhones } from '../access/known-phones'
import type { Circles, Closing, Invitations } from '../core/circles'
import type { Home } from '../core/home'
import type { Passkeys } from '../core/passkeys'
import { AppError } from './app-error'
import { allow, DONE, enter, orMissing, orRefused, whole } from './results'
import type { RefuseLink } from './results'
import type { Handlers } from './types'

interface CircleModules {
  circles: Circles
  home: Home
  closing: Closing
  phones: KnownPhones
  waysIn: Pick<Passkeys['waysIn'], 'proveToClose'>
  invitations: Invitations
}

/** Circles, who is in them, and invitations. */
export function createCircleHandlers(
  { circles, home, closing, phones, waysIn, invitations }: CircleModules,
  refuseLink: RefuseLink,
) {
  return {
    seeCircles: async (_input, { caller }) => whole(await home.circles(caller.personId)),
    pinCircles: async ({ circleIds }, { caller }) => {
      allow(await home.pin(caller.personId, circleIds), 'pinned')
      return DONE
    },
    startCircle: async (input, { caller }) => orRefused(await circles.start(caller.personId, input)),
    seeCircle: ({ circleId }, { caller }) => {
      circles.noteOpened(circleId)
      return circles.see(caller.personId, circleId)
    },
    changeCircle: async (input, { caller }) => orMissing(await circles.changeCircle(caller.personId, input)),
    closeCircle: async ({ proof, ...input }, { caller, address }) => {
      allow(await waysIn.proveToClose(caller.personId, 'close_circle', proof, address), 'proved')
      allow(await closing.circle(caller.personId, input), 'closed')
      return DONE
    },

    addMember: async (input, { caller }) => orRefused(await circles.add(caller.personId, input)),
    removeMember: async (input, { caller }) => {
      allow(await circles.remove(caller.personId, input), 'removed')
      return DONE
    },
    seeMembers: async ({ circleId }, { caller }) => whole((await circles.see(caller.personId, circleId)).members),
    seeMember: async (which, { caller }) => orMissing(await circles.member(caller.personId, which)),
    changeMember: async (input, { caller }) => orRefused(await circles.change(caller.personId, input)),
    changeRelationship: async (input, { caller }) => orRefused(await circles.relate(caller.personId, input)),
    leaveCircle: async ({ circleId }, { caller }) => {
      allow(await circles.leave(caller.personId, circleId), 'removed')
      return DONE
    },

    invite: async (input, { caller }) => ({
      ...DONE,
      ...orRefused(await invitations.invite(caller.personId, input)),
    }),
    seeInvitations: async ({ circleId }, { caller }) => whole(await invitations.in(caller.personId, circleId)),
    takeBackInvitation: async (which, { caller }) => {
      if (!(await invitations.takeBack(caller.personId, which))) throw new AppError('not_found')
      return DONE
    },
    seeInvitation: async (_input, { address, invitation }) =>
      (await invitations.see(invitation)) ?? refuseLink(address),
    declineInvitation: async (_input, { address, invitation }) =>
      (await invitations.decline(invitation)) ? DONE : refuseLink(address),
    acceptInvitation: async (_input, { address, caller, invitation }) => {
      const accepted = await invitations.accept(caller.personId, invitation)
      if (accepted === 'link_unusable') return refuseLink(address)
      allow(accepted, 'accepted')
      return DONE
    },
    join: async (input, { address, invitation, phone, setPhone, setSession }) => {
      const joined = await invitations.join(invitation, input, { address, phone })
      if (joined === 'link_unusable') return refuseLink(address)
      const { email, ...session } = orRefused(joined)
      setPhone(await phones.remember(phone, session.person.id, email))
      return enter(session, setSession)
    },
  } satisfies Handlers
}
