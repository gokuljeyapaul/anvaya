import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { leaveCircle, removeMember, send } from '../support/circles'
import { saysIsThem } from '../support/confirming'
import { allowAi } from '../support/letter-drafts'
import { cardFor, IN_TAMIL, records, replies, talkers, turnFor } from '../support/own-language'
import type { Talkers } from '../support/own-language'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const LAUGHED = { kind: 'text', text: 'And then she laughed.' } as const
const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let family: Talkers
beforeEach(async () => {
  world = await createWorld()
  family = await talkers(world)
})

describe('what was read aloud for one person', () => {
  /** Waiting, tried again, failed or ready: whoever it isn't for sees the same all along. */
  async function neverChangesFor(call: Call, threadId: string, kind: 'question' | 'story'): Promise<void> {
    const look = async () => [await turnFor(call, threadId, kind), await cardFor(call, family.circle, threadId)]
    const before = await look()
    expect(before).toMatchObject([{ readAloud: null, understanding: null }, { readAloud: null }])
    for (let tries = 0; tries < 4; tries += 1) {
      await world.settle()
      await world.tick()
      expect(await look()).toEqual(before)
    }
  }

  it.each(['is ready', 'fails'])('is never hinted at to whoever typed it, when it %s', async (how) => {
    const { arjun, appa, asks } = family
    if (how === 'fails') world.ai.broken.add('read_aloud')
    const asked = await asks()
    expect(asked.turns).toMatchObject([{ readAloud: null, understanding: null }])
    await neverChangesFor(arjun, asked.id, 'question')
    expect(Boolean((await turnFor(appa, asked.id)).readAloud)).toBe(how === 'is ready')
  })

  it('is never hinted at to the rest of the circle, who may hear the story and its question', async () => {
    const { arjun, appa, meera, asks } = family
    await allowAi(appa)
    const { id } = await asks()
    const story = await replies(appa, id, LAUGHED)
    expect(story).toMatchObject({ readAloud: null, understanding: null })
    must(await send(arjun, 'confirmSpeaker', { turnId: story.id }))
    for (const kind of ['question', 'story'] as const) await neverChangesFor(meera.call, id, kind)
    expect((await turnFor(appa, id)).readAloud).toBeTruthy()
    expect((await turnFor(arjun, id, 'story')).readAloud).toBeTruthy()
  })

  it("doesn't make its asker wait or worry over a recorded question that is written down already", async () => {
    const { arjun, appa, asks } = family
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'Hello?', startMs: 0, endMs: 400 }] }
    world.ai.broken.add('read_aloud')
    const { id } = await asks(await records(world, arjun))
    expect((await turnFor(arjun, id)).understanding?.status).toBe('waiting')
    const askerSees = async () => {
      expect(await turnFor(arjun, id)).toMatchObject({
        readAloud: null,
        understanding: { status: 'ready', transcript: world.ai.transcript },
      })
    }
    await world.settle()
    await askerSees()
    for (let tries = 0; tries < 4; tries += 1) await world.tick()
    await askerSees()
    expect((await turnFor(appa, id)).understanding?.status).toBe('failed')
  })
})

describe('it closes', () => {
  let threadId: string
  beforeEach(async () => {
    ;({ id: threadId } = await family.asks())
    await world.settle()
    expect((await turnFor(family.appa, threadId)).readAloud?.text).toBe(IN_TAMIL)
  })

  it.each<[string, () => Promise<{ ok: boolean }>]>([
    ['leaves', () => leaveCircle(family.appa, family.circle)],
    ['is taken out', () => removeMember(family.arjun, family.circle, family.appaId)],
  ])('with the thread, when somebody %s', async (_how, goes) => {
    expect(await goes()).toMatchObject({ ok: true })
    expect(await send(family.appa, 'seeThread', { threadId })).toEqual(HIDDEN)
    expect(await send(family.appa, 'seeThreads', { circleId: family.circle.id })).toEqual(HIDDEN)
  })

  it("when whoever asked says that this isn't them", async () => {
    must(await saysIsThem(family.arjun, family.circle, family.appaId, false))
    expect(await send(family.appa, 'seeThread', { threadId })).toEqual(HIDDEN)
    expect(await cardFor(family.appa, family.circle, threadId)).toBeUndefined()
  })

  it('when the turn is deleted, and its sound goes with it', async () => {
    const { arjun, appa } = family
    await allowAi(appa)
    await replies(appa, threadId, { kind: 'text', text: 'There were many.' })
    const reply = await replies(appa, threadId, LAUGHED)
    await world.settle()
    const url = (await turnFor(arjun, threadId, 'reply')).readAloud?.url ?? ''
    expect(await world.files.open(url)).not.toBeNull()
    must(await send(appa, 'deleteTurn', { turnId: reply.id }))
    await world.settle()
    expect(await world.files.open(url)).toBeNull()
    await expect(turnFor(arjun, threadId, 'reply')).rejects.toThrow('no reply')
  })
})
