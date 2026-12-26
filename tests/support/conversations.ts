import type { Circle, Thread } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import type { Someone } from './circles'
import { ask, must } from './people'

const says = (text: string) => ({ kind: 'text', text }) as const

/** Both have accounts. */
export async function asks(
  { call }: Someone,
  circle: Pick<Circle, 'id'>,
  teller: Pick<Someone, 'id'>,
  text = 'What did you see?',
  forChildId?: string,
): Promise<Thread> {
  const input = { circleId: circle.id, tellerId: teller.id, question: says(text), withoutJoining: false }
  return must(await ask(call, { ...input, ...(forChildId !== undefined && { forChildId }) })).thread
}

/** The one who was asked tells it, and the one who asked says "Yes, that's them". From then on the circle hears it. */
export async function tells(teller: Someone, asker: Someone, { id: threadId }: Pick<Thread, 'id'>): Promise<string> {
  const { id } = must(await teller.call('reply', { threadId, said: says('The sea') }))
  must(await asker.call('confirmSpeaker', { turnId: id }))
  return id
}

export const seeThread = (call: Call, { id }: Pick<Thread, 'id'>) => call('seeThread', { threadId: id })
export const titleFor = async (call: Call, thread: Pick<Thread, 'id'>) => must(await seeThread(call, thread)).title

/** `changedAt` is what they saw last, unless a test says otherwise. */
export async function renames(call: Call, thread: Pick<Thread, 'id'>, title: string | null, changedAt?: string) {
  const seen = changedAt === undefined ? await seeThread(call, thread) : null
  // Somebody who can't see it, or isn't told when it was changed, makes something up.
  const known = changedAt ?? (seen?.ok ? seen.data.changedAt : undefined) ?? new Date().toISOString()
  return call('renameThread', { threadId: thread.id, title, changedAt: known })
}
