import { describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { household, talksToHelper } from '../support/helper'
import { allowAi, draftWorld, seeDraft, spentIn, startDraft, times } from '../support/letter-drafts'
import { SOUND_TYPES, SPOKEN } from '../support/made/sound'
import { sends } from '../support/media'
import { appaAnswers, arjunAsksAppa, must, storyIn } from '../support/people'
import { askerCalled, asksAloud, recordsALetter, recordsFor } from '../support/sounds'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Enough to look at half an hour, too. */
const ENOUGH = { safetyPersonDailyPaise: 5000, safetyDailyLimitPaise: 5000 }
vi.setConfig({ testTimeout: 60_000 })
const A_MINUTE = 49
const TO_TYPE_A_MINUTE = 50
/** As much AI as one recording may ever cost. */
const MOST_MINUTES = 30

const transcribed = (world: World) => world.ai.calls.filter((call) => call === 'transcribe').length
/** Money has to be set aside before a paid call, so with a paisa less there is no call. */
async function asksWith(dailyLimitPaise: number, how: Parameters<typeof recordsFor>[2]) {
  const world = await createWorld({ ...ENOUGH, dailyLimitPaise })
  const arjun = await askerCalled(world, 'Arjun')
  const asked = await asksAloud(world, arjun, how)
  await world.settle()
  const { turns } = must(await arjun.call('seeThread', { threadId: asked.threadId }))
  return { world, arjun, ...asked, status: turns[0]?.understanding?.status }
}

/** A sound that a WebM may hold, and that we don't know how to count. */
function nobodyKnows(minutes = 1) {
  const file = SPOKEN['audio/webm']({ minutes })
  file.set(new TextEncoder().encode('A_FLAC'), Buffer.from(file).indexOf('A_OPUS'))
  return file
}

describe('how long a recording is', () => {
  // Whoever sends it can write anything in it. Only the sound itself has to be paid for.
  it.each(SOUND_TYPES)('is worked out before it is paid for, whatever the file says: %s', async (contentType) => {
    for (const lies of [false, true]) {
      const how = { contentType, minutes: 12, lies }
      const tooLittle = await asksWith(12 * A_MINUTE - 1, how)
      expect(transcribed(tooLittle.world), 'with a paisa too little').toBe(0)
      expect(tooLittle.status).toBe('daily_limit')
      expect(transcribed((await asksWith(12 * A_MINUTE, how)).world), 'with just enough').toBe(1)
    }
  })

  it.each(SOUND_TYPES)('is at most half an hour for AI, and a longer one still plays: %s', async (contentType) => {
    const fine = await asksWith(7500, { contentType, minutes: MOST_MINUTES })
    expect(transcribed(fine.world)).toBe(1)

    for (const lies of [false, true]) {
      const { world, arjun, turnId, status } = await asksWith(7500, { contentType, minutes: 31, lies })
      await world.tick()
      expect(world.ai.calls).toEqual([])
      expect(await spentIn(world)).toBe(0)
      expect(status).toBe('too_long')
      const { url } = must(await arjun.call('play', { turnId }))
      expect((await world.files.open(url))?.bytes.length).toBeGreaterThan(10_000)
      expect(world.problems).toEqual([])
    }
  })

  it('is the same for a story from a private link', async () => {
    const world = await createWorld(ENOUGH)
    const asked = await arjunAsksAppa(world)
    const appa = world.browser(asked.linkUrl)
    const file = SPOKEN['audio/webm']({ minutes: 45 })
    const { audioId, uploadUrl } = must(
      await appa('startAnswerUpload', { contentType: 'audio/webm', bytes: file.length }),
    )
    world.upload(uploadUrl, file)
    must(await appa('answer', { audioId, aiAllowed: true }))
    await world.settle()
    const { id, understanding } = await storyIn(asked)
    expect(understanding).toMatchObject({ status: 'too_long', transcript: null, translation: [] })
    expect(world.ai.calls).toEqual([])
    must(await asked.arjun('play', { turnId: id }))
  })

  it('is not guessed when nobody can tell: it is kept, but nobody can look at it, so nobody else hears it', async () => {
    const file = nobodyKnows()
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    const appa = world.browser(asked.linkUrl)
    const { audioId, uploadUrl } = must(
      await appa('startAnswerUpload', { contentType: 'audio/webm', bytes: file.length }),
    )
    world.upload(uploadUrl, file)
    must(await appa('answer', { audioId, aiAllowed: true }))
    await world.settle()
    await world.tick()
    await expect(storyIn(asked)).rejects.toThrow('no story')
    expect(world.ai.calls).toEqual([])
    expect(await spentIn(world)).toBe(0)
    expect(world.safety.asked.filter(({ pass }) => pass === 'listen')).toEqual([])
    expect(world.files.stored.size).toBe(1)
    expect(world.problems).toEqual([])
  })

  it('still counts all of it when hardly anything was said', async () => {
    // Sarvam listens to the quiet parts as well. The last word here is said within the first minute.
    for (const words of [undefined, []]) {
      const world = await createWorld(ENOUGH)
      if (words) world.ai.transcript = { language: 'en-IN', words }
      const arjun = await askerCalled(world, 'Arjun')
      await asksAloud(world, arjun, { minutes: 12 })
      await world.settle()
      expect(transcribed(world)).toBe(1)
      expect(await spentIn(world)).toBeGreaterThanOrEqual(12 * A_MINUTE)
      // And a little to read it aloud.
      expect(await spentIn(world)).toBeLessThan(13 * A_MINUTE)
    }
  })
})

describe('how long a letter is', () => {
  const dictates = async (dailyLimitPaise: number, minutes: number) => {
    const world = await draftWorld({ dailyLimitPaise })
    const { call } = await newPerson(world, 'Paati')
    await allowAi(call)
    const { id } = must(await startDraft(call, [await recordsALetter(world, call, minutes)]))
    await world.settle()
    return { started: times(world.helpers, 'start_letter'), draft: must(await seeDraft(call, id)), world }
  }

  it('is worked out before it is paid for', async () => {
    expect((await dictates(12 * TO_TYPE_A_MINUTE - 1, 12)).started).toBe(0)
    expect((await dictates(12 * TO_TYPE_A_MINUTE, 12)).started).toBe(1)
  })

  it('is at most half an hour, and it says so', async () => {
    expect((await dictates(7500, MOST_MINUTES)).started).toBe(1)
    const { started, draft, world } = await dictates(7500, 31)
    expect(started).toBe(0)
    expect(draft).toMatchObject({ status: 'too_long', text: null })
    expect(await spentIn(world)).toBe(0)
  })

  it('is not guessed when nobody can tell, and it says so', async () => {
    const world = await draftWorld()
    const { call } = await newPerson(world, 'Paati')
    await allowAi(call)
    const mediaId = await sends(world, call, nobodyKnows(), { kind: 'voice', contentType: 'audio/webm' })
    const { id } = must(await startDraft(call, [mediaId]))
    await world.settle()
    expect(times(world.helpers, 'start_letter')).toBe(0)
    expect(must(await seeDraft(call, id))).toMatchObject({ status: 'unknown_length', text: null })
    expect(await spentIn(world)).toBe(0)
  })
})

describe('what somebody says to the helper', () => {
  // It is paid for as half a minute.
  it('is not listened to when it goes on for longer', async () => {
    const world = await createWorld()
    const { paati } = await household(world)
    const talking = await talksToHelper(world, paati.call)
    const audioId = await recordsFor(world, paati.call, { minutes: 2 })
    world.helper.words.push('Any new messages?')
    await talking.tell({ kind: 'said', audioId, pendingId: null })
    expect(world.helper.heard).toEqual([])
  })

  it('is not listened to when nobody can tell how long it is', async () => {
    const world = await createWorld()
    const { paati } = await household(world)
    const talking = await talksToHelper(world, paati.call)
    const file = nobodyKnows()
    const { audioId, uploadUrl } = must(
      await paati.call('startUpload', { contentType: 'audio/webm', bytes: file.length }),
    )
    world.upload(uploadUrl, file)
    world.helper.words.push('Any new messages?')
    const before = await spentIn(world)
    await talking.tell({ kind: 'said', audioId, pendingId: null })
    expect(world.helper.heard).toEqual([])
    expect(await spentIn(world)).toBe(before)
  })
})

it('a story of ordinary length is understood as before', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await appaAnswers(world, asked.linkUrl, true)
  await world.settle()
  expect((await storyIn(asked)).understanding?.status).toBe('ready')
})
