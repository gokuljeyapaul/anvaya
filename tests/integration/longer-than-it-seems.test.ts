import { describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { spentIn } from '../support/letter-drafts'
import { manyPieces, packedAsOne, TRICK_MINUTES, TRICKS } from '../support/made/tricks'
import { finishMedia, startMedia } from '../support/media'
import { arjunAsksAppa, ask, must, storyIn } from '../support/people'
import { askerCalled, asksAloud } from '../support/sounds'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })
const A_MINUTE = 49

describe('a recording that is longer than it seems', () => {
  it.each(Object.entries(TRICKS))('gets no AI, or is refused: %s', async (_what, [contentType, make]) => {
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    const appa = world.browser(asked.linkUrl)
    const file = make()
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType, bytes: file.length }))
    world.upload(uploadUrl, file)
    const answered = await appa('answer', { audioId, aiAllowed: true })
    await world.settle()
    await world.tick()
    expect(world.ai.calls, `it plays for ${String(TRICK_MINUTES)} minutes`).toEqual([])
    expect(await spentIn(world)).toBe(0)
    // Nobody can look at it either, so only its teller hears it.
    if (answered.ok) await expect(storyIn(asked)).rejects.toThrow('no story')
    else expect(answered.error).toBe('file_type_refused')
  })

  // Whatever trick nobody has thought of yet: then it works once, and not again and again.
  it('is paid for by its last word, when that comes later than we counted', async () => {
    const world = await createWorld({ dailySharePaise: 2000 })
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 40 * 60_000 }] }
    const arjun = await askerCalled(world, 'Arjun')
    for (let i = 0; i < 5; i += 1) {
      await asksAloud(world, arjun, { minutes: 1 })
      await world.settle()
    }
    expect(world.ai.calls.filter((call) => call === 'transcribe').length).toBeLessThan(5)
    expect(await spentIn(world)).toBeGreaterThanOrEqual(40 * A_MINUTE)
  })

  // Without a decoder, nobody can tell these from one long packet. A known gap, and this is what is left of it.
  it('works once at most, when many quiet frames look like one', async () => {
    const world = await createWorld({ dailySharePaise: 2000 })
    const end = TRICK_MINUTES * 60_000
    world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: end }] }
    const arjun = await askerCalled(world, 'Arjun')
    const file = packedAsOne(100)
    for (let i = 0; i < 3; i += 1) {
      const { audioId, uploadUrl } = must(
        await arjun.call('startUpload', { contentType: 'audio/mp4', bytes: file.length }),
      )
      world.upload(uploadUrl, file)
      const question = { kind: 'audio', audioId } as const
      const { circle, tellerId, call } = arjun
      must(await ask(call, { circleId: circle.id, tellerId, question, withoutJoining: false }))
      await world.settle()
    }
    expect(world.ai.calls.filter((call) => call === 'transcribe').length).toBeLessThanOrEqual(1)
  })
})

it('a voice with hundreds of thousands of pieces is refused, before they fill the memory', async () => {
  const world = await createWorld()
  const { call } = await newPerson(world, 'Paati')
  const file = manyPieces(300_000)
  const { mediaId, uploadUrl } = must(
    await startMedia(call, { kind: 'voice', contentType: 'audio/mp4', bytes: file.length }),
  )
  world.upload(uploadUrl, file)
  must(await finishMedia(call, mediaId))
  await world.settle()
  const { rows } = await world.db.query('select status from media')
  expect(rows).toEqual([{ status: 'refused' }])
})
