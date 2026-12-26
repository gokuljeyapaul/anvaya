import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, InvitationId, PersonId } from '../ids'
import {
  Circle,
  City,
  Email,
  Invited,
  Language,
  Member,
  Name,
  NewName,
  Password,
  Person,
  Role,
  TimeZone,
  Timestamp,
} from '../models'
import { NewTag } from '../tag'
import { CircleAtHome, MOST_PINNED } from '../home'
import { invitationHolder, signedIn, listOf, member, none, Done, Proven } from './parts'

/** Someone without an account, by their name and by what the person adding them calls them. */
const Newcomer = z.object({ name: NewName, callName: NewName, language: Language })

/** What whoever invites them would say. Only they see it, and only they can make it theirs. */
const Suggested = { tag: NewTag.optional() }
/** Someone already in the circle without a login, such as Appa, or someone new to it. */
const Invitee = z.union([
  z.object({ kind: z.literal('already_here'), personId: PersonId, ...Suggested }),
  Newcomer.extend({ kind: z.literal('new'), ...Suggested }),
])

const InCircle = z.object({ circleId: CircleId, personId: PersonId })

/** Circles, who is in them, and invitations. */
export const circles = endpoints({
  /** Their own, oldest first. */
  seeCircles: {
    method: 'GET',
    path: '/circles',
    summary: 'See your circles, and who is in them',
    tag: 'Circles',
    statuses: [200],
    access: signedIn,
    input: none,
    output: listOf(CircleAtHome),
  },
  /** All of them at once, in this order. The others aren't pinned any more. */
  pinCircles: {
    method: 'PUT',
    path: '/me/pinned-circles',
    summary: 'Choose which of your circles come first',
    tag: 'Circles',
    statuses: [204],
    access: signedIn,
    input: z.object({
      circleIds: z
        .array(CircleId)
        .max(MOST_PINNED)
        .refine((ids) => new Set(ids).size === ids.length),
    }),
    output: Done,
  },
  startCircle: {
    method: 'POST',
    path: '/circles',
    summary: 'Start a circle',
    tag: 'Circles',
    statuses: [201],
    made: { at: '/circles/:circleId', from: 'id' },
    access: signedIn,
    input: z.object({ name: NewName, teller: Newcomer.optional(), withoutChildren: z.boolean().optional() }),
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
  /**
   * Its name, or whether children can be in it. Making it one without children takes whatever is there for a child away at
   * once, and changing it back brings nothing back.
   */
  changeCircle: {
    method: 'PATCH',
    path: '/circles/:circleId',
    summary: 'Rename a circle, or keep children out of it',
    tag: 'Circles',
    statuses: [200],
    access: member('change_circle', 'circle'),
    input: z
      .object({ circleId: CircleId, name: NewName.optional(), withoutChildren: z.boolean().optional() })
      .refine(({ name, withoutChildren }) => name !== undefined || withoutChildren !== undefined),
    output: Circle,
  },
  /** The name exactly as it is, so nobody closes the wrong one, and a fresh proof. Everything in it goes, for everyone. */
  closeCircle: {
    method: 'POST',
    path: '/circles/:circleId/closure',
    summary: 'Close a circle for everyone, and delete what is in it',
    tag: 'Circles',
    statuses: [204],
    access: member('close_circle', 'circle'),
    input: Proven.extend({ circleId: CircleId, name: z.string().max(80) }),
    output: Done,
  },
  /** What the circle has them as, and what the person asking calls them. */
  seeMembers: {
    method: 'GET',
    path: '/circles/:circleId/members',
    summary: 'See who is in a circle',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: listOf(Member),
  },
  /** They have no account, and can then be asked by a private link, or invited to take their place. */
  addMember: {
    method: 'POST',
    path: '/circles/:circleId/members',
    summary: 'Add somebody without an account to a circle',
    tag: 'Circles',
    statuses: [201],
    made: { at: '/circles/:circleId/members/:personId', from: 'id' },
    access: member('add_member', 'circle'),
    input: Newcomer.extend({ circleId: CircleId }),
    output: Member,
  },
  leaveCircle: {
    method: 'DELETE',
    path: '/circles/:circleId/members/me',
    summary: 'Leave a circle',
    tag: 'Circles',
    statuses: [204],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: Done,
  },
  seeMember: {
    method: 'GET',
    path: '/circles/:circleId/members/:personId',
    summary: 'See one person in a circle',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: InCircle,
    output: Member,
  },
  /**
   * What isn't sent stays as it is, and when one of them is refused, all do. Everything but the role is only for
   * someone who hasn't joined, and so can't say it themselves. A new city without its time zone clears the old one, because nobody
   * is ever shown the time zone, and letters by post would land by the wrong clock.
   */
  changeMember: {
    method: 'PATCH',
    path: '/circles/:circleId/members/:personId',
    summary: `Choose a core member, or correct what is known of somebody who hasn't joined`,
    tag: 'Circles',
    statuses: [200],
    access: {
      ...member('change_member', 'circle'),
      fields: {
        role: 'set_role',
        name: 'correct_member',
        language: 'correct_member',
        city: 'set_member_city',
        timeZone: 'set_member_city',
      },
    },
    input: InCircle.extend({
      role: Role.optional(),
      name: NewName.optional(),
      language: Language.optional(),
      city: City.nullable().optional(),
      timeZone: TimeZone.nullable().optional(),
    })
      .refine(({ role, name, language, city }) => [role, name, language, city].some((one) => one !== undefined))
      .refine(({ city, timeZone }) => city !== undefined || timeZone === undefined),
    output: Member,
  },
  /**
   * Only theirs, whoever asks. "Yes, that's them", or "Not them", which can be said again. And what they call them, such
   * as "Appa", or null for nothing.
   */
  changeRelationship: {
    method: 'PATCH',
    path: '/circles/:circleId/members/:personId/relationship',
    summary: `Say "Yes, that's them", or what you call somebody`,
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: InCircle.extend({ isThem: z.boolean().optional(), callName: NewName.nullable().optional() }).refine(
      ({ isThem, callName }) => isThem !== undefined || callName !== undefined,
    ),
    output: Member,
  },
  removeMember: {
    method: 'DELETE',
    path: '/circles/:circleId/members/:personId',
    summary: 'Take somebody out of a circle',
    tag: 'Circles',
    statuses: [204],
    access: member('remove_member', 'circle'),
    input: InCircle,
    output: Done,
  },

  // Invitations. Whoever holds one sends its secret in a header. Looking changes nothing.
  /** Who has been asked, and could still join. */
  seeInvitations: {
    method: 'GET',
    path: '/circles/:circleId/invitations',
    summary: 'See who is invited to a circle',
    tag: 'Invitations',
    statuses: [200],
    access: member('invite', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: listOf(Invited),
  },
  /** Its link stops working, and an email that hasn't gone yet never goes. */
  takeBackInvitation: {
    method: 'DELETE',
    path: '/circles/:circleId/invitations/:invitationId',
    summary: 'Take an invitation back',
    tag: 'Invitations',
    statuses: [204],
    access: member('invite', 'circle'),
    input: z.object({ circleId: CircleId, invitationId: InvitationId }),
    output: Done,
  },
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
    method: 'GET',
    path: '/invitation',
    summary: 'See who invites, and to which circle',
    tag: 'Invitations',
    statuses: [200],
    access: invitationHolder,
    input: none,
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
    path: '/invitation/accounts',
    summary: 'Join from an invitation, with a new account and a password',
    tag: 'Invitations',
    statuses: [201],
    access: invitationHolder,
    input: z.object({ password: Password, email: Email.optional() }),
    output: Person,
  },
  /** For someone who already has an account. One with another email than the invited one is refused. */
  acceptInvitation: {
    method: 'POST',
    path: '/invitation/membership',
    summary: 'Join from an invitation, with the account you have',
    tag: 'Invitations',
    statuses: [204],
    access: { who: 'invited_member' },
    input: none,
    output: Done,
  },
  declineInvitation: {
    method: 'DELETE',
    path: '/invitation',
    summary: 'Say no to an invitation',
    tag: 'Invitations',
    statuses: [204],
    access: invitationHolder,
    input: none,
    output: Done,
  },
})
