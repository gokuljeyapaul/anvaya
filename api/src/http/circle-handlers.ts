import type { Guessing } from '../access/guessing'
import type { Circles, Closing, Invitations } from '../core/circles'
import { AppError } from './app-error'
import { allow, DONE, enter, orMissing, orRefused, whole } from './results'
import type { RefuseLink } from './results'
import type { Handlers } from './types'

interface CircleModules {
  circles: Circles
  closing: Closing
  guessing: Guessing
  invitations: Invitations
}

/** Circles, who is in them, and invitations. */
export function createCircleHandlers(
  { circles, closing, guessing, invitations }: CircleModules,
  refuseLink: RefuseLink,
) {
  return {
    seeCircles: async (_input, { caller }) => whole(await circles.of(caller.personId)),
    startCircle: (input, { caller }) => circles.start(caller.personId, input),
    seeCircle: ({ circleId }, { caller }) => {
      circles.noteOpened(circleId)
      return circles.see(caller.personId, circleId)
    },
    renameCircle: async (input, { caller }) => orMissing(await circles.rename(caller.personId, input)),
    closeCircle: async (input, { caller }) => {
      allow(await closing.circle(caller.personId, input), 'closed')
      return DONE
    },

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
    join: async (input, { address, invitation, setSession }) => {
      const joined = await invitations.join(invitation, input, address)
      if (joined === 'link_unusable') return refuseLink(address)
      if (joined !== 'email_taken') return enter(joined, setSession)
      // It may be the password that was wrong, so this is a way to guess one too.
      return enter((await guessing.isOneTooMany(address)) ? 'too_many_tries' : null, setSession)
    },
  } satisfies Handlers
}
