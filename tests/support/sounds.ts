import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn, startAlone } from './circles'
import type { Someone } from './circles'
import { allowsAi } from './helper'
import { SPOKEN } from './made/sound'
import type { SoundType, Spoken } from './made/sound'
import { sends } from './media'
import { ask, must } from './people'
import type { World } from './world'

/** A recording that goes on this long, sent as a phone does. */
export async function recordsFor(
  world: World,
  call: Call,
  { contentType = 'audio/webm', ...spoken }: Spoken & { contentType?: SoundType },
): Promise<string> {
  const file = SPOKEN[contentType](spoken)
  const { audioId, uploadUrl } = must(await call('startUpload', { contentType, bytes: file.length }))
  world.upload(uploadUrl, file)
  return audioId
}

/** Somebody who allows AI, alone in a circle with one person to ask. */
export interface Asker extends Someone {
  circle: Circle
  tellerId: Someone['id']
}
export async function askerCalled(world: World, name: string): Promise<Asker> {
  const someone = await newPerson(world, name)
  const circle = must(await startAlone(someone.call, `The ${name}s`))
  const teller = await relativeIn(world, circle, `Aunt${name}`)
  await allowsAi(someone.call)
  return { ...someone, circle, tellerId: teller.id }
}

/** A question asked aloud. */
export async function asksAloud(
  world: World,
  { call, circle, tellerId }: Asker,
  how: Parameters<typeof recordsFor>[2] = { minutes: 1 },
) {
  const question = { kind: 'audio', audioId: await recordsFor(world, call, how) } as never
  const { thread } = must(await ask(call, { circleId: circle.id, tellerId, question, withoutJoining: false }))
  const [turn] = thread.turns
  if (!turn) throw new Error('A question without a turn')
  return { threadId: thread.id, turnId: turn.id }
}

/** A recording that goes on this long, ready to be typed out. */
export const recordsALetter = (world: World, call: Call, minutes: number, contentType: SoundType = 'audio/webm') =>
  sends(world, call, SPOKEN[contentType]({ minutes }), { kind: 'voice', contentType })
