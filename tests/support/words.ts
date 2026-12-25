import type { Circle, KeptWord } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { List } from './home'

/** `mine` is whether the person looking keeps it, alone or with others. */
export type Kept = KeptWord & { mine: boolean }

/** The words this circle has kept. */
export const ourWords = (call: Call, circle: Pick<Circle, 'id'>) =>
  send<List<Kept>>(call, 'ourWords', { circleId: circle.id })
/** From their own side only. It stays while anybody else keeps it. */
export const letWordGo = (call: Call, wordId: string) => send<object>(call, 'letWordGo', { wordId })
