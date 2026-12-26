import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, MemoryId, PersonId, PostId, ReportId, TurnId } from '../ids'
import { Named } from '../models'
import { Agreement, Report, SafetyCategory, SafetyThing } from '../safety'
import { Done, listOf, member, none, Paging, signedIn } from './parts'

/** What keeps a circle safe. A `check` on a post, letter, memory, turn, profile or circle says how that one is doing. */
export const safety = endpoints({
  seeAgreement: {
    method: 'GET',
    path: '/me/agreement',
    summary: 'See whether you agreed that what you share is checked first',
    tag: 'Safety',
    statuses: [200],
    access: signedIn,
    input: none,
    output: Agreement,
  },
  /** Said wherever an account is opened, so only whoever was here before has to. Until then sharing answers `check_needed`. */
  agree: {
    method: 'PUT',
    path: '/me/agreement',
    summary: 'Agree that what you share is checked first',
    tag: 'Safety',
    statuses: [204],
    access: signedIn,
    input: none,
    output: Done,
  },
  /** Once, and once more after an admin said no. After that it changes nothing. At most 10 a day: `too_many_tries`. */
  dispute: {
    method: 'POST',
    path: '/disputes',
    summary: 'Dispute that something of yours is held. An admin will then see that one thing',
    tag: 'Safety',
    statuses: [204],
    access: signedIn,
    input: z.object({ what: SafetyThing, letsAnAdminSeeIt: z.literal(true) }),
    output: Done,
  },
  /** Nobody is told who reported it, not even an admin. */
  report: {
    method: 'POST',
    path: '/reports',
    summary: 'Report something you received. It is hidden from you at once',
    tag: 'Safety',
    statuses: [201],
    access: signedIn,
    input: z.object({ what: SafetyThing, category: SafetyCategory }),
    output: Report,
  },
  seeReports: {
    method: 'GET',
    path: '/reports',
    summary: 'See what you reported',
    tag: 'Safety',
    statuses: [200],
    access: signedIn,
    input: Paging,
    output: listOf(Report),
  },
  takeBackReport: {
    method: 'DELETE',
    path: '/reports/:reportId',
    summary: 'Take a report back, and see the thing again if others can',
    tag: 'Safety',
    statuses: [204],
    access: signedIn,
    input: z.object({ reportId: ReportId }),
    output: Done,
  },
  seeBlocked: {
    method: 'GET',
    path: '/blocks',
    summary: 'See whom you blocked',
    tag: 'Safety',
    statuses: [200],
    access: signedIn,
    input: none,
    output: listOf(Named),
  },
  block: {
    method: 'PUT',
    path: '/blocks/:personId',
    summary: 'Block somebody from one of your circles. They are not told',
    tag: 'Safety',
    statuses: [204],
    access: signedIn,
    input: z.object({ personId: PersonId }),
    output: Done,
  },
  unblock: {
    method: 'DELETE',
    path: '/blocks/:personId',
    summary: 'Stop blocking somebody',
    tag: 'Safety',
    statuses: [204],
    access: signedIn,
    input: z.object({ personId: PersonId }),
    output: Done,
  },
  /** Its author hears `taken_out` if they share it there again. */
  takeOutPost: {
    method: 'DELETE',
    path: '/circles/:circleId/posts/:postId',
    summary: 'Take a post out of a circle you run. Its author keeps it',
    tag: 'Safety',
    statuses: [204],
    access: member('take_out', 'circle'),
    input: z.object({ circleId: CircleId, postId: PostId }),
    output: Done,
  },
  takeOutMemory: {
    method: 'DELETE',
    path: '/circles/:circleId/memories/:memoryId',
    summary: 'Take a memory out of a circle you run. Its owner keeps it',
    tag: 'Safety',
    statuses: [204],
    access: member('take_out', 'circle'),
    input: z.object({ circleId: CircleId, memoryId: MemoryId }),
    output: Done,
  },
  takeOutStory: {
    method: 'DELETE',
    path: '/circles/:circleId/turns/:turnId',
    summary: 'Take a story out of a circle you run. Asker and teller keep it',
    tag: 'Safety',
    statuses: [204],
    access: member('take_out', 'circle'),
    input: z.object({ circleId: CircleId, turnId: TurnId }),
    output: Done,
  },
})
