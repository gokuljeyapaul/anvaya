import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { Proof } from './passkeys'
import { ARJUN } from './people'

/** Arjun runs most circles here. Anybody else says how they prove who they are. */
export const closeCircle = (
  call: Call,
  { id }: Pick<Circle, 'id'>,
  name: string,
  proof: Proof = { password: ARJUN.password },
) => send<object>(call, 'closeCircle', { circleId: id, name, proof })
/** An email proves nothing, and is here only to be refused. */
export const closeAccount = (call: Call, proof: Proof | { email: string }) =>
  send<object>(call, 'closeAccount', { proof })
