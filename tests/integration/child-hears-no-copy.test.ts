import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { leaveView, openView, previewFor, seeStory, seeView, shelves, VIEW_OPEN, withAChild } from '../support/children'
import type { Household } from '../support/children'
import { PASSWORD } from '../support/circles'
import { startMedia } from '../support/media'
import { appaJoins, ask, must, QUESTION } from '../support/people'
import {
  askFor,
  hears,
  lends,
  lendVoice,
  listenTo,
  seeReading,
  seeReadings,
  seeTales,
  seeVoice,
  seeVoices,
  takeVoiceBack,
  TALES,
} from '../support/readings'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
let family: Household
let appa: Call
beforeEach(async () => {
  world = await createWorld({ tales: TALES })
  listenTo(world.ai)
  family = await withAChild(world)
  const { arjun, circle, appaId } = family
  const question = { circleId: circle.id, tellerId: appaId, question: QUESTION, withoutJoining: true }
  appa = await appaJoins(world, { arjun: arjun.call, circle, ...must(await ask(arjun.call, question)) })
})

/** Appa lends his voice, and has his own story read in it. */
async function isReadInHisVoice() {
  const { circle, storyId, appaId } = family
  await lends(world, appa, [circle])
  const what = { kind: 'story', turnId: storyId }
  const { id } = must(await askFor(appa, circle, { what, language: 'ta-IN', voiceOf: appaId }))
  await world.settle()
  expect(await hears(world, appa, id)).toMatch(/^copied/)
  return id
}
const soundAt = async (url: string) => {
  const file = await world.files.open(url)
  return file && new TextDecoder().decode(file.bytes)
}

it('a child hears the one who told the story, also when it was read in a copied voice', async () => {
  const { meera, child, storyId } = family
  const readingId = await isReadInHisVoice()
  const { story } = must(await previewFor(meera.call, child.id, storyId))
  await shelves(meera.call, child.id, storyId)
  must(await openView(meera.call, child.id))
  for (const { url } of [story, must(await seeStory(meera.call, storyId))]) {
    const sound = await soundAt(url)
    expect(sound).not.toBeNull()
    expect(sound).not.toMatch(/^(?:copied|standard)/)
    expect(url).not.toContain(readingId)
  }
  // His no takes back the copy, and what he told himself stays.
  must(await takeVoiceBack(appa))
  must(await seeStory(meera.call, storyId))
})

it('nothing about voices and readings can be reached from a child’s view', async () => {
  const { meera, child, circle } = family
  const readingId = await isReadInHisVoice()
  const mediaId = await lends(world, meera.call, [circle])
  must(await openView(meera.call, child.id))
  const { call } = meera
  const tries = [
    seeVoice(call),
    lendVoice(call, mediaId, [circle]),
    takeVoiceBack(call),
    seeVoices(call, circle),
    seeTales(call),
    askFor(call, circle, { voiceOf: meera.id }),
    seeReadings(call, circle),
    seeReading(call, readingId),
    startMedia(call, { kind: 'voice_sample', contentType: 'audio/wav', bytes: 1000 }),
  ]
  for (const refused of await Promise.all(tries)) expect(refused).toEqual(VIEW_OPEN)
  must(await seeView(call))
  must(await leaveView(call, { password: PASSWORD }))
  expect(must(await seeVoice(call)).voice).not.toBeNull()
})
