import type { Input } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { createChild } from '../support/children'
import { send } from '../support/circles'
import { addSaid, addSide, asks, gatheredFamily, leaveGathering, says, seeGathering } from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { askParent, becomeParent, keepChildOut, stepBack } from '../support/parents'
import { must } from '../support/people'

/** SPEC 30: a question for a child that was kept back is for others as one that never was, whatever happened around it. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }
const NOWHERE = '00000000-0000-4000-8000-000000000000'
const TEXT = { kind: 'text', text: 'It was Paati.' } as const
type Call = Parameters<typeof send>[0]
const reply = (call: Call, threadId: string, said: Input<'reply'>['said'] = TEXT) =>
  send<{ id: string }>(call, 'reply', { threadId, said })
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
const keepOut = async () => {
  must(await keepChildOut(family.arjun.call, childId, family.circle))
  await family.world.settle()
}
/** What somebody hears about this thread, in every way there is to ask for it. */
const hears = async (call: Call, threadId: string) => ({
  see: await send(call, 'seeThread', { threadId }),
  gathering: await seeGathering(call, threadId),
  side: await addSide(call, threadId, 'I sang too'),
  reply: await reply(call, threadId),
  leave: await leaveGathering(call, threadId),
  recording: await addSaid(call, threadId, { kind: 'audio', audioId: NOWHERE } as Input<'reply'>['said']),
  replyRecording: await reply(call, threadId, { kind: 'audio', audioId: NOWHERE } as Input<'reply'>['said']),
  rename: await send(call, 'renameThread', { threadId, title: 'Songs' }),
})

it('whoever was asked hears the same as of nothing, by the thread and by the question in it', async () => {
  const { turns } = must(await send<{ turns: { id: string }[] }>(family.arjun.call, 'seeThread', { threadId: asked }))
  await keepOut()
  const nothing = await hears(family.appa.call, NOWHERE)
  expect(await hears(family.appa.call, asked)).toEqual(nothing)
  expect(await hears(family.appa.call, turns[0]?.id ?? '')).toEqual(nothing)
})

it.each(['before', 'after'] as const)('also when its asker added something %s the child was kept out', async (when) => {
  const { arjun, appa } = family
  const adds = async () => {
    await says(arjun.call, asked, 'Take your time.')
    await family.world.settle()
  }
  if (when === 'before') await adds()
  await keepOut()
  if (when === 'after') await adds()
  expect(await hears(appa.call, asked)).toEqual(await hears(appa.call, NOWHERE))
  expect(JSON.stringify(must(await send(appa.call, 'seeThreads', { circleId: family.circle.id })))).not.toContain(asked)
})

it('a parent who was only asked, or has stepped back, is no parent here', async () => {
  const { arjun, meera, circle } = family
  const { id } = must(await asks(arjun.call, circle, meera, 'Which song?', { forChildId: childId })).thread
  must(await askParent(arjun.call, childId, meera))
  await keepOut()
  expect(await reply(meera.call, id)).toEqual(NOT_FOUND)
  must(await becomeParent(meera.call, childId, []))
  expect(await addSide(meera.call, id, 'I did')).toEqual(NOT_FOUND)
  must(await stepBack(meera.call, childId))
  expect(await reply(meera.call, id)).toEqual(NOT_FOUND)
})

it('a story that goes takes the way to answer with it, and one nobody has confirmed lets nobody else in', async () => {
  const { world, appa, meera, arjun } = family
  const { id: turnId } = must(await reply(appa.call, asked))
  await world.settle()
  await keepOut()
  expect(await addSide(meera.call, asked, 'I heard it')).toEqual(NOT_FOUND)
  await says(appa.call, asked, 'And twice.')
  const seen = JSON.stringify(must(await send(appa.call, 'seeThread', { threadId: asked })))
  expect(seen).not.toContain('Who sang?')
  must(await arjun.call('confirmSpeaker', { turnId }))
  const side = must(await addSide(meera.call, asked, 'I heard it'))
  expect(JSON.stringify(side) + JSON.stringify(must(await seeGathering(meera.call, asked)))).not.toContain('Who sang?')
  must(await send(appa.call, 'deleteTurn', { turnId }))
  await world.settle()
  expect(await reply(appa.call, asked)).toEqual(NOT_FOUND)
})
