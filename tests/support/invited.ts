import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { List } from './home'

/** Somebody who has been asked to join, and hasn't answered yet. */
export interface Invited {
  id: string
  name: string
  invitedBy: { personId: string; name: string } | null
  expiresAt: string
  /** Only for whoever invited them. Null for everybody else, and when there is none. */
  email: string | null
}

export const seeInvitations = (call: Call, circle: Pick<Circle, 'id'>) =>
  send<List<Invited>>(call, 'seeInvitations', { circleId: circle.id })
export const takeBackInvitation = (call: Call, circle: Pick<Circle, 'id'>, invitationId: string) =>
  send<object>(call, 'takeBackInvitation', { circleId: circle.id, invitationId })
