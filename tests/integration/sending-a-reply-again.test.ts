import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn, send } from '../support/circles'
import type { Someone } from '../support/circles'
import { arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { WEBM } from '../support/made/voices'

vi.setConfig({ testTimeout: 30_000 })

const REFUSED = { ok: false, error: 'invalid_request' }

describe('sending the same recording again, because the phone never heard back', () => {
  let world: World
  let arjun: Call
  let circle: Circle
  let meera: Someone
  let threadId: string
  let audioId: string

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
    meera = await relativeIn(world, circle, 'Meera')
    threadId = await asks(meera)
    audioId = await records(meera.call)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const asks = async ({ id: tellerId }: Someone) =>
    must(await ask(arjun, { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: false })).thread.id
  async function records(call: Call): Promise<string> {
    const upload = must(await call('startUpload', WEBM))
    world.upload(upload.uploadUrl)
    return upload.audioId
  }
  const sends = (call: Call, to = threadId) =>
    send<{ id: string; kind: string }>(call, 'reply', { threadId: to, said: { kind: 'audio', audioId } })
  const turnsIn = async (id: string) =>
    must(await send<{ turns: { id: string }[] }>(arjun, 'seeThread', { threadId: id })).turns

  it('gives the same story, kept once, however often and however fast', async () => {
    const story = must(await sends(meera.call))
    expect(story.kind).toBe('story')
    for (const again of [await sends(meera.call), ...(await Promise.all([1, 2].map(() => sends(meera.call))))]) {
      expect(again).toMatchObject({ ok: true, data: { id: story.id, kind: 'story' } })
    }
    // Cleaning the recording changes nothing about whose it is.
    await world.settle()
    expect(must(await sends(meera.call)).id).toBe(story.id)
    expect((await turnsIn(threadId)).filter(({ id }) => id === story.id)).toHaveLength(1)
    expect(await turnsIn(threadId)).toHaveLength(2)
  })

  it('gives the same reply, when a story was told before it', async () => {
    must(await sends(meera.call))
    audioId = await records(meera.call)
    const reply = must(await sends(meera.call))
    expect(reply.kind).toBe('reply')
    expect(must(await sends(meera.call))).toMatchObject({ id: reply.id, kind: 'reply' })
    expect(await turnsIn(threadId)).toHaveLength(3)
  })

  it('is still refused in another thread, from somebody else, and once the story is deleted', async () => {
    const other = await asks(meera)
    const { id: turnId } = must(await sends(meera.call))
    expect(await sends(meera.call, other)).toEqual(REFUSED)
    expect(await sends(arjun)).toEqual(REFUSED)
    const diya = await newPerson(world, 'Diya')
    expect(await sends(diya.call)).toEqual({ ok: false, error: 'not_found' })
    expect(await turnsIn(other)).toHaveLength(1)
    expect(await turnsIn(threadId)).toHaveLength(2)

    must(await send(meera.call, 'deleteTurn', { turnId }))
    expect(await sends(meera.call)).toEqual(REFUSED)
    expect(await turnsIn(threadId)).toHaveLength(1)
  })
})
