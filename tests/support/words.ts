import type { Circle, Output } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { List } from './home'

export type Kept = Output<'keepWord'>

/** The words this circle has kept. */
export const ourWords = (call: Call, circle: Pick<Circle, 'id'>) =>
  send<List<Kept>>(call, 'ourWords', { circleId: circle.id })
