import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, PersonId } from '../ids'
import { Circle, City, Email, Language, Name, NewsItem, Password, Person, Role, TimeZone, Timestamp } from '../models'
import { anyone, signedIn, member, none, Done, Token } from './parts'

/** Someone already in the circle without a login, such as Appa, or someone new to it. */
const Invitee = z.union([
  z.object({ kind: z.literal('already_here'), personId: PersonId }),
  z.object({ kind: z.literal('new'), name: Name, callName: Name, language: Language }),
])

/** Circles, who is in them, and invitations. */
export const circles = endpoints({
  // Home and circles
  home: {
    method: 'GET',
    path: '/home',
    summary: 'See yourself, your circles and what is new',
    tag: 'Circles',
    statuses: [200],
    access: signedIn,
    input: none,
    output: z.object({ me: Person, circles: z.array(Circle), news: z.array(NewsItem) }),
  },
  startCircle: {
    method: 'POST',
    path: '/circles',
    summary: 'Start a circle',
    tag: 'Circles',
    statuses: [201],
    made: { at: '/circles/:circleId', from: 'id' },
    access: signedIn,
    input: z.object({ name: Name, teller: z.object({ name: Name, callName: Name, language: Language }).optional() }),
    output: Circle,
  },
  seeCircle: {
    method: 'GET',
    path: '/circles/:circleId',
    summary: 'See a circle and who is in it',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: Circle,
  },
  /** The name exactly as it is, so nobody closes the wrong one. Everything in it goes, for everyone. */
  closeCircle: {
    method: 'POST',
    path: '/circles/:circleId/closure',
    summary: 'Close a circle for everyone, and delete what is in it',
    tag: 'Circles',
    statuses: [204],
    access: member('close_circle', 'circle'),
    input: z.object({ circleId: CircleId, name: z.string().max(80) }),
    output: Done,
  },
  removeMember: {
    method: 'DELETE',
    path: '/circles/:circleId/members/:personId',
    summary: 'Take somebody out of a circle',
    tag: 'Circles',
    statuses: [204],
    access: member('remove_member', 'circle'),
    input: z.object({ circleId: CircleId, personId: PersonId }),
    output: Done,
  },
  setRole: {
    method: 'PUT',
    path: '/circles/:circleId/members/:personId/role',
    summary: 'Make somebody a core member, or an ordinary one again',
    tag: 'Circles',
    statuses: [200],
    access: member('set_role', 'circle'),
    input: z.object({ circleId: CircleId, personId: PersonId, role: Role }),
    output: Circle,
  },
  /** For someone who hasn't joined, and so can't say it themselves. Nobody is ever shown the time zone. */
  setMemberCity: {
    method: 'PUT',
    path: '/circles/:circleId/members/:personId/city',
    summary: `Say where somebody who hasn't joined lives`,
    tag: 'Circles',
    statuses: [200],
    access: member('set_member_city', 'circle'),
    input: z.object({
      circleId: CircleId,
      personId: PersonId,
      city: City.nullable(),
      timeZone: TimeZone.nullable().default(null),
    }),
    output: Circle,
  },
  /** "Yes, that's them", or "Not them". Everyone says it for themselves, and can say it again. */
  confirmMember: {
    method: 'PUT',
    path: '/circles/:circleId/members/:personId/confirmation',
    summary: `Say "Yes, that's them", or "Not them"`,
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId, personId: PersonId, isThem: z.boolean() }),
    output: Circle,
  },
  leaveCircle: {
    method: 'DELETE',
    path: '/circles/:circleId/membership',
    summary: 'Leave a circle',
    tag: 'Circles',
    statuses: [204],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: Done,
  },

  // Invitations. Looking changes nothing: only join and decline do.
  /** Without an email, whoever invites them passes the link on. */
  invite: {
    method: 'POST',
    path: '/circles/:circleId/invitations',
    summary: 'Invite somebody to a circle',
    tag: 'Invitations',
    statuses: [201],
    access: member('invite', 'circle'),
    input: z.object({ circleId: CircleId, email: Email.optional(), who: Invitee }),
    /** The link is there only when no email carries it, and never again. */
    output: Done.extend({ linkUrl: z.url().nullable() }),
  },
  seeInvitation: {
    method: 'POST',
    path: '/invitations/lookup',
    summary: 'See who invites, and to which circle',
    tag: 'Invitations',
    statuses: [200],
    access: anyone,
    input: z.object({ token: Token }),
    output: z.object({
      invitedBy: Name,
      circleName: Name,
      name: Name,
      expiresAt: Timestamp,
      /** Whether joining with a password asks for an email. Never says which one an invitation was sent to. */
      needsEmail: z.boolean(),
    }),
  },
  /** The email is theirs to say when the invitation has none, and never otherwise. */
  join: {
    method: 'POST',
    path: '/invitations/accounts',
    summary: 'Join from an invitation, with a new account and a password',
    tag: 'Invitations',
    statuses: [201],
    access: anyone,
    input: z.object({ token: Token, password: Password, email: Email.optional() }),
    output: Person,
  },
  /** For someone who already has an account. One with another email than the invited one is refused. */
  acceptInvitation: {
    method: 'POST',
    path: '/invitations/acceptance',
    summary: 'Join from an invitation, with the account you have',
    tag: 'Invitations',
    statuses: [204],
    access: signedIn,
    input: z.object({ token: Token }),
    output: Done,
  },
  declineInvitation: {
    method: 'POST',
    path: '/invitations/refusal',
    summary: 'Say no to an invitation',
    tag: 'Invitations',
    statuses: [204],
    access: anyone,
    input: z.object({ token: Token }),
    output: Done,
  },
})
