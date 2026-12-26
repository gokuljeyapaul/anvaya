import type { Input, Thread } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drops, NOTHING, watches } from '../support/calm'
import { createChild, removeChild } from '../support/children'
import { send } from '../support/circles'
import { addSaid, addSide, asks, gatheredFamily, leaveGathering, says, seeGathering } from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { createMemory, put } from '../support/memories'
import { records, replies } from '../support/own-language'
import { allowChild, askParent, becomeParent, keepChildOut, twoCircles } from '../support/parents'
import { must } from '../support/people'
import { dispute, onlyCase, openAgain, postOf, shutDown, twoAdmins, WAR } from '../support/safety'
import { writes } from '../support/timelines'

/** SPEC 30: a question for a child that was kept back, or waits for a parent's yes, is for others as if it weren't there. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }
const NOWHERE = '00000000-0000-4000-8000-000000000000'
const TEXT = { kind: 'text', text: 'It was Paati.' } as const
const reply = (call: Parameters<typeof send>[0], threadId: string, said: Input<'reply'>['said'] = TEXT) =>
  send<{ id: string }>(call, 'reply', { threadId, said })

describe('a question for a child who is kept out since', () => {
  let family: GatheredFamily
  let childId: string
  let asked: string
  beforeEach(async () => {
    family = await gatheredFamily()
    childId = must(await createChild(family.arjun.call, family.circle)).id
    asked = must(await asks(family.arjun.call, family.circle, family.appa, 'Who sang?', { forChildId: childId })).thread
      .id
    await family.world.settle()
  })
  const keepOut = async () => must(await keepChildOut(family.arjun.call, childId, family.circle))

  it.each(['neither', 'the child is allowed again', 'the profile has gone'])(
    'is answered, replied to, left or given a side by nobody but its asker, like one that never was: %s',
    async (what) => {
      const { arjun, appa, meera, circle } = family
      await keepOut()
      if (what === 'the child is allowed again') must(await allowChild(arjun.call, childId, circle))
      if (what === 'the profile has gone') must(await removeChild(arjun.call, childId))
      for (const { call } of [appa, meera])
        for (const id of [asked, NOWHERE]) {
          expect(await reply(call, id)).toEqual(NOT_FOUND)
          expect(await addSide(call, id, 'I sang too')).toEqual(NOT_FOUND)
          expect(await leaveGathering(call, id)).toEqual(NOT_FOUND)
        }
      expect((await reply(arjun.call, asked)).ok).toBe(true)
      // What the asker adds makes nothing of the question open again.
      expect(await reply(appa.call, asked)).toEqual(NOT_FOUND)
    },
  )

  it('leaves whoever was just answering it their recording, as their own', async () => {
    const { world, appa } = family
    const said = await records(world, appa.call)
    if (said.kind !== 'audio') throw new Error('Nothing was recorded')
    await keepOut()
    for (let tries = 0; tries < 2; tries += 1)
      expect(await addSaid(appa.call, asked, said as Input<'reply'>['said'])).toEqual(NOT_FOUND)
    expect(await reply(appa.call, asked, said as Input<'reply'>['said'])).toEqual(NOT_FOUND)
    await world.settle()
    await world.tick()
    // It can be kept, or told somewhere else.
    must(await send(appa.call, 'finishMedia', { mediaId: said.audioId, status: 'sent' }))
    await world.settle()
    const memory = { title: 'My song', things: [put('media', said.audioId)] }
    must(await createMemory(appa.call, memory))
  })

  it('goes from open screens with what its asker added, and that comes to nobody afterwards', async () => {
    const { world, arjun, appa } = family
    const { id } = await says(arjun.call, asked, 'Take your time.')
    await world.settle()
    const hears = await watches(appa.call)
    await keepOut()
    expect(drops(await hears(), id)).toBe(true)
    await says(arjun.call, asked, 'Or later.')
    await world.settle()
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('says so to its asker alone, and only then', async () => {
    const { arjun, appa, meera, circle } = family
    const other = must(await asks(arjun.call, circle, meera, 'Who danced?')).thread.id
    const finds = async (call: typeof arjun.call, id: string) =>
      JSON.stringify([
        await send(call, 'seeThread', { threadId: id }),
        await seeGathering(call, id),
        await send(call, 'seeThreads', { circleId: circle.id }),
        await send(call, 'seeNews', {}),
      ])
    expect(await finds(arjun.call, asked)).not.toContain('isKeptBack')
    await replies(appa.call, asked, TEXT)
    const untold = must(await asks(arjun.call, circle, appa, 'Who sat?', { forChildId: childId })).thread.id
    await family.world.settle()
    await keepOut()
    for (const allowed of [false, true]) {
      if (allowed) must(await allowChild(arjun.call, childId, circle))
      const { turns } = must(await send<Thread>(arjun.call, 'seeThread', { threadId: asked }))
      expect(turns.map(({ kind, isKeptBack }) => [kind, isKeptBack])).toEqual([
        ['question', true],
        ['story', undefined],
      ])
      expect(JSON.stringify(must(await seeGathering(arjun.call, asked)))).toContain('"isKeptBack":true')
      expect(JSON.stringify(must(await seeGathering(arjun.call, untold)))).toContain('"isKeptBack":true')
      for (const { call } of [appa, meera])
        for (const id of [asked, untold]) expect(await finds(call, id)).not.toContain('isKeptBack')
      expect(await finds(arjun.call, other)).not.toContain('isKeptBack')
    }
  })

  it('no longer says when it opens, not in its thread, nor with its story, nor in the list', async () => {
    const { world, arjun, meera, circle } = family
    world.change({ shareWaitMinutes: 10 })
    const { id } = must(await asks(arjun.call, circle, meera, 'Who cooked?', { forChildId: childId })).thread
    await world.settle()
    const finds = async () =>
      JSON.stringify([
        must(await send(arjun.call, 'seeThread', { threadId: id })),
        must(await seeGathering(arjun.call, id)),
        must(await send(arjun.call, 'seeThreads', { circleId: circle.id })),
      ])
    expect((await finds()).split('"opensAt"')).toHaveLength(4)
    await keepOut()
    const found = await finds()
    expect(found).toContain('"isKeptBack":true')
    expect(found).not.toContain('"opensAt"')
  })

  it('can still be answered by another parent, who knows of the child', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await asks(arjun.call, circle, meera, 'Which song?', { forChildId: childId })).thread
    must(await askParent(arjun.call, childId, meera))
    must(await becomeParent(meera.call, childId, [circle]))
    await keepOut()
    expect((await reply(meera.call, id)).ok).toBe(true)
  })

  it('leaves a story that was told before as it was, also for a side', async () => {
    const { world, arjun, appa, meera } = family
    const story = await replies(appa.call, asked, TEXT)
    await world.settle()
    must(await arjun.call('confirmSpeaker', { turnId: story.id }))
    await keepOut()
    await says(appa.call, asked, 'And she sang it twice.')
    expect((await addSide(meera.call, asked, 'I heard it too')).ok).toBe(true)
  })
})

it('one that waits for a parent’s yes is answered by nobody else until then', async () => {
  const { world, meera, arjun, suresh, circle, cousins, child } = await twoCircles()
  const { first, second } = await twoAdmins(world)
  for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
  const { id } = must(await asks(meera.call, cousins, suresh, 'Which swing?', { forChildId: child.id })).thread
  const war = await writes(arjun.call, WAR, [cousins])
  await world.settle()
  must(await dispute(arjun.call, postOf(war)))
  const { id: caseId } = await onlyCase(first.call)
  must(await askParent(meera.call, child.id, arjun))
  must(await shutDown(first.call, caseId, 'circle', 'now'))
  must(await becomeParent(arjun.call, child.id, [circle]))
  must(await openAgain(second.call, caseId, 'circle'))
  expect(await reply(suresh.call, id)).toEqual(NOT_FOUND)
  expect(await addSide(suresh.call, id, 'I fell off it')).toEqual(NOT_FOUND)
  must(await allowChild(arjun.call, child.id, cousins))
  expect((await reply(suresh.call, id)).ok).toBe(true)
})
