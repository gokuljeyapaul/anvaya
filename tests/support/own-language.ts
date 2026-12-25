import type { Circle, PersonId, Turn } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { relativeIn, send } from './circles'
import type { Someone } from './circles'
import { atHome } from './home'
import type { List } from './home'
import { allowAi } from './letter-drafts'
import { appaJoins, arjunAsksAppa, must, QUESTION } from './people'
import { WEBM } from './made/voices'
import type { World } from './world'

/** What was said, in the language of whoever it was made for, and the sound of it. */
export interface ReadAloud {
  text: string
  url: string
  expiresAt: string
}
export type SeenTurn = Omit<Turn, 'readAloud'> & { readAloud?: ReadAloud | null }
export interface SeenThread {
  id: string
  turns: SeenTurn[]
}
export interface SeenCard {
  id: string
  question: string | null
  readAloud?: ReadAloud | null
}
type Said = { kind: 'text'; text: string } | { kind: 'audio'; audioId: string }

export const IN_TAMIL = `[ta-IN] ${QUESTION.text}`

export interface Talkers {
  /** Speaks English, and has allowed AI. */
  arjun: Call
  /** Speaks Tamil, and has an account of his own. */
  appa: Call
  appaId: PersonId
  /** Is in the circle, but isn't one of the two. */
  meera: Someone
  circle: Circle
  asks: (question?: Said, tellerId?: PersonId) => Promise<SeenThread>
}

/** Nothing has been sent to AI yet, so all that is counted is counted from here. */
export async function talkers(world: World): Promise<Talkers> {
  const asked = await arjunAsksAppa(world)
  const { arjun, circle } = asked
  const appa = await appaJoins(world, asked)
  const appaId = must(await atHome(appa)).me.id
  const meera = await relativeIn(world, circle, 'Meera')
  await allowAi(arjun)
  return {
    arjun,
    appa,
    appaId,
    meera,
    circle,
    asks: async (question = QUESTION, tellerId = appaId) => {
      const input = { circleId: circle.id, tellerId, question, withoutJoining: false }
      return must(await send<{ thread: SeenThread }>(arjun, 'ask', input)).thread
    },
  }
}

export async function turnFor(call: Call, threadId: string, kind: Turn['kind'] = 'question'): Promise<SeenTurn> {
  const { turns } = must(await send<SeenThread>(call, 'seeThread', { threadId }))
  const turn = turns.findLast((one) => one.kind === kind)
  if (!turn) throw new Error(`There is no ${kind} in this thread`)
  return turn
}

export async function cardFor(call: Call, circle: Pick<Circle, 'id'>, threadId: string): Promise<SeenCard | undefined> {
  const { items } = must(await send<List<SeenCard>>(call, 'seeThreads', { circleId: circle.id }))
  return items.find(({ id }) => id === threadId)
}

export const replies = async (call: Call, threadId: string, said: Said): Promise<SeenTurn> =>
  must(await send<SeenTurn>(call, 'reply', { threadId, said }))

export async function records(world: World, call: Call): Promise<Said> {
  const { audioId, uploadUrl } = must(await call('startUpload', WEBM))
  world.upload(uploadUrl)
  return { kind: 'audio', audioId }
}
