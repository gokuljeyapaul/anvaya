import type { Output, Person } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { holding } from './browser'
import { send } from './circles'

/** Somebody who opened an invitation. Its secret goes along by itself, and never as something they say. */
const holds = <T>(call: Call, token: string, name: string, input: object = {}) =>
  send<T>(holding(call, token), name, input)

export const seesInvitation = (call: Call, token: string) =>
  holds<Output<'seeInvitation'>>(call, token, 'seeInvitation')
export const joins = (call: Call, token: string, login: { password: string; email?: string }) =>
  holds<Person>(call, token, 'join', login)
export const accepts = (call: Call, token: string) => holds<object>(call, token, 'acceptInvitation')
export const declines = (call: Call, token: string) => holds<object>(call, token, 'declineInvitation')
