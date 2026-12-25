import { z } from 'zod'
import { ChildHere } from '../child'
import { endpoints } from '../endpoint'
import { CircleId, PersonId } from '../ids'
import { MyTag, NewTag } from '../tag'
import { Done, listOf, member } from './parts'

const OneCircle = z.object({ circleId: CircleId })

/** Who somebody is in one circle, and which children are there. */
export const tags = endpoints({
  /** One's own in this circle, and what was suggested. A screen asks for it right after joining. */
  seeMyTag: {
    method: 'GET',
    path: '/circles/:circleId/members/me/tag',
    summary: 'See who you are in this circle, and what was suggested',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: OneCircle,
    output: MyTag,
  },

  /** Also how somebody says yes to a suggestion, which is gone after that. */
  setMyTag: {
    method: 'PUT',
    path: '/circles/:circleId/members/me/tag',
    summary: 'Say who you are in this circle',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: OneCircle.extend({ tag: NewTag }),
    output: MyTag,
  },

  /** The suggestion goes too. */
  removeMyTag: {
    method: 'DELETE',
    path: '/circles/:circleId/members/me/tag',
    summary: 'Say nothing any more about who you are in this circle',
    tag: 'Circles',
    statuses: [204],
    access: member('see_circle', 'circle'),
    input: OneCircle,
    output: Done,
  },

  /** For a bad one. Nobody can put another in its place but the person themselves. */
  takeOutTag: {
    method: 'DELETE',
    path: '/circles/:circleId/members/:personId/tag',
    summary: 'Take a bad tag off somebody',
    tag: 'Circles',
    statuses: [204],
    access: member('take_out', 'circle'),
    input: OneCircle.extend({ personId: PersonId }),
    output: Done,
  },

  /** Only those whose every parent has said yes to this circle. They aren't members, and take up no place. */
  seeCircleChildren: {
    method: 'GET',
    path: '/circles/:circleId/children',
    summary: 'See the children who are here with their parents',
    tag: 'Circles',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: OneCircle,
    output: listOf(ChildHere),
  },
})
