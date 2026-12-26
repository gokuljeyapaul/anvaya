import { z } from 'zod'
import { ChildCircle, Parent, ParentRequest } from '../child'
import { endpoints } from '../endpoint'
import { ChildId, CircleId, PersonId } from '../ids'
import { Done, listOf, member, MOST_CIRCLES, none, signedIn } from './parts'

const OneChild = z.object({ childId: ChildId })
const lookAfter = member('look_after', 'child')

/** Who looks after a child, and in which circles the child is allowed. */
export const parents = endpoints({
  /** A child is in no circle until every parent has said yes to it. */
  seeChildCircles: {
    method: 'GET',
    path: '/children/:childId/circles',
    summary: 'See in which circles a child is allowed, and whose yes is missing',
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild,
    output: listOf(ChildCircle),
  },

  /** One's own yes. For a circle that one is in, or that the other parent has said yes to. */
  allowChild: {
    method: 'PUT',
    path: '/children/:childId/circles/:circleId',
    summary: 'Say yes to a child being in a circle',
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild.extend({ circleId: CircleId }),
    output: Done,
  },

  /** One no is enough. What was made for the child goes from that circle at once, and stays its author's own. */
  keepChildOut: {
    method: 'DELETE',
    path: '/children/:childId/circles/:circleId',
    summary: 'Take a child out of a circle',
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild.extend({ circleId: CircleId }),
    output: Done,
  },

  /** Two at most, with whoever was asked. */
  seeParents: {
    method: 'GET',
    path: '/children/:childId/parents',
    summary: 'See who looks after a child',
    tag: 'Children',
    statuses: [200],
    access: lookAfter,
    input: OneChild,
    output: listOf(Parent),
  },

  /** Only somebody with an account, from a circle that both are in. */
  askParent: {
    method: 'PUT',
    path: '/children/:childId/parents/:personId',
    summary: 'Ask somebody to look after a child with you',
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild.extend({ personId: PersonId }),
    output: Done,
  },

  /** Only until they have said yes. After that nobody can put them out. */
  takeBackAsking: {
    method: 'DELETE',
    path: '/children/:childId/parents/:personId',
    summary: 'Stop asking somebody to look after a child with you',
    tag: 'Children',
    statuses: [204],
    access: lookAfter,
    input: OneChild.extend({ personId: PersonId }),
    output: Done,
  },

  seeParentRequests: {
    method: 'GET',
    path: '/me/parent-requests',
    summary: 'See who asks you to look after a child with them',
    tag: 'Children',
    statuses: [200],
    access: signedIn,
    input: none,
    output: listOf(ParentRequest),
  },

  /** With the circles that they say yes to as well. The child goes from every other, but for one that is closed for now. */
  becomeParent: {
    method: 'PUT',
    path: '/children/:childId/parents/me',
    summary: 'Say yes to looking after a child',
    tag: 'Children',
    statuses: [204],
    access: signedIn,
    input: OneChild.extend({ iAmTheirGuardian: z.literal(true), circleIds: z.array(CircleId).max(MOST_CIRCLES) }),
    output: Done,
  },

  /** A no to being asked, or the end of a yes. Nobody else can say it for them. */
  stepBack: {
    method: 'DELETE',
    path: '/children/:childId/parents/me',
    summary: 'Say no to looking after a child, or stop',
    tag: 'Children',
    statuses: [204],
    access: signedIn,
    input: OneChild,
    output: Done,
  },
})
