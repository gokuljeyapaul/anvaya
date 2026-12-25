import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'

export const closeCircle = (call: Call, { id }: Pick<Circle, 'id'>, name: string) =>
  send<object>(call, 'closeCircle', { circleId: id, name })
/** With the password. An email proves nothing, and is here only to be refused. */
export const closeAccount = (call: Call, proof: { password: string } | { email: string }) =>
  send<object>(call, 'closeAccount', proof)
