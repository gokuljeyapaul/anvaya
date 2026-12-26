import { z } from 'zod'
import { endpoints } from '../endpoint'
import { AdminCaseId, PersonId } from '../ids'
import { Media, Name, Timestamp } from '../models'
import { AdminCase, AdminClosure, AdminRecord, DecisionReason, SafetyThing } from '../safety'
import { admin as admins, Done, listOf, none, Paging, Proven } from './parts'

const OfCase = z.object({ caseId: AdminCaseId })
const Of = AdminClosure.shape.of
/** Only written down, for the two of them. */
const Reason = DecisionReason.optional()

/** Links that end after minutes. */
const Shown = z.object({
  words: z.string().nullable(),
  files: z.array(z.object({ kind: Media.shape.kind, url: z.url(), expiresAt: Timestamp })),
})

/** For the two people who run Anvaya. They see what waits, and nothing else of any family. */
export const admin = endpoints({
  /** Anybody who isn't one gets `not_found`, whatever they prove. It leaves their own session as it was. */
  startAdmin: {
    method: 'POST',
    path: '/admin/sessions',
    summary: 'Prove who you are, to be an admin for 15 minutes',
    tag: 'Admins',
    statuses: [204],
    access: { who: 'admin_to_be' },
    input: Proven,
    output: Done,
  },
  endAdmin: {
    method: 'DELETE',
    path: '/admin/sessions/current',
    summary: 'Stop being an admin',
    tag: 'Admins',
    statuses: [204],
    access: admins,
    input: none,
    output: Done,
  },
  seeCases: {
    method: 'GET',
    path: '/admin/cases',
    summary: 'See what waits for an admin, without what it holds',
    tag: 'Admins',
    statuses: [200],
    access: admins,
    input: Paging,
    output: listOf(AdminCase),
  },
  takeOrder: {
    method: 'POST',
    path: '/admin/cases',
    summary: 'Close something at once because the authorities ordered it',
    tag: 'Admins',
    statuses: [201],
    made: { at: '/admin/cases/:caseId', from: 'id' },
    access: admins,
    input: z.object({ order: SafetyThing }),
    output: AdminCase,
  },
  seeCase: {
    method: 'GET',
    path: '/admin/cases/:caseId',
    summary: 'See one case, without what it holds',
    tag: 'Admins',
    statuses: [200],
    access: admins,
    input: OfCase,
    output: AdminCase,
  },
  /**
   * People are "Person A" and "Person B" around it. Names inside the words themselves can't be hidden. For a child case,
   * which the list only says is there, nothing opens without `mayShowAChild`.
   */
  lookAtCase: {
    method: 'POST',
    path: '/admin/cases/:caseId/looks',
    summary: 'Look at the one thing a case is about. Every look is written down',
    tag: 'Admins',
    statuses: [200],
    access: admins,
    input: OfCase.extend({ mayShowAChild: z.literal(true).optional() }),
    output: Shown.extend({
      /** What its author changed since, the last first and at most 10. Only for a child case: one answer is for all of it. */
      earlier: z.array(Shown),
    }),
  },
  /** Written down like a look. For any other case there is `not_found`. */
  askWhoItIs: {
    method: 'POST',
    path: '/admin/cases/:caseId/disclosures',
    summary: 'Ask whose it is, only for a child case or an order, with a reason',
    tag: 'Admins',
    statuses: [200],
    access: admins,
    input: OfCase.extend({ because: AdminRecord.shape.because.unwrap() }),
    output: z.object({
      people: z.array(z.object({ as: z.string(), personId: PersonId, name: Name, email: z.string().nullable() })),
    }),
  },
  /**
   * Not by whoever reported it: `not_yours_to_decide`. `look_again` when somebody has added something since the
   * `version` that they saw. Then nothing is decided. Let through, it can still be closed: see `stillClosed`.
   */
  decideCase: {
    method: 'PUT',
    path: '/admin/cases/:caseId/decision',
    summary: 'Let it be seen, or keep it closed. Deciding again undoes it',
    tag: 'Admins',
    statuses: [204],
    access: admins,
    input: OfCase.extend({ decision: z.enum(['open', 'closed']), version: z.number().int(), reason: Reason }),
    output: Done,
  },
  /** For good only once the other admin asks for the same. Until then it is closed for now. */
  shutDown: {
    method: 'PUT',
    path: '/admin/cases/:caseId/closures/:of',
    summary: 'Close the account or the circle that a case is about',
    tag: 'Admins',
    statuses: [204],
    access: admins,
    input: OfCase.extend({ of: Of, for: z.enum(['now', 'good']), reason: Reason }),
    output: Done,
  },
  openAgain: {
    method: 'DELETE',
    path: '/admin/cases/:caseId/closures/:of',
    summary: 'Undo closing an account or a circle for now',
    tag: 'Admins',
    statuses: [204],
    access: admins,
    input: OfCase.extend({ of: Of }),
    output: Done,
  },
  seeRecords: {
    method: 'GET',
    path: '/admin/records',
    summary: 'See everything admins did',
    tag: 'Admins',
    statuses: [200],
    access: admins,
    input: Paging,
    output: listOf(AdminRecord),
  },
})
