import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { everything } from '../support/housekeeping'
import { hoursPass } from '../support/events'
import { finishMedia, startMedia } from '../support/media'
import { must } from '../support/people'
import {
  askFor,
  kamalaReads,
  lends,
  lendVoice,
  LONG,
  readingsIn,
  readingWorld,
  SAMPLE,
  seeReading,
  seeVoices,
  takeVoiceBack,
} from '../support/readings'
import type { ReadingWorld } from '../support/readings'

describe('taking a voice back while a story is being read in it', () => {
  let family: ReadingWorld
  beforeEach(async () => {
    family = await readingWorld()
    await lends(family.world, family.kamala.call, [family.circle])
  })
  afterEach(() => {
    expect(family.world.problems).toEqual([])
  })

  /** Kamala says no at this very moment, once. */
  function saysNoOnce(): () => Promise<void> {
    let said = false
    return async () => {
      if (said) return
      said = true
      must(await takeVoiceBack(family.kamala.call))
      // Everything there is by now is cleared, before this worker goes on.
      await family.world.tickAlone()
    }
  }

  it.each(['while it is being read', 'just before its sound is saved', 'just after its sound was saved'])(
    'leaves nothing of it: %s',
    async (when) => {
      const { world, voices, arjun, circle, kamala } = family
      const sayNo = saysNoOnce()
      if (when.startsWith('while')) voices.whileReading = sayNo
      else if (when.startsWith('just before')) world.files.beforeWriting = sayNo
      else world.files.afterWriting = sayNo
      const { id } = must(await askFor(arjun, circle, { what: LONG, voiceOf: kamala.id }))
      await world.settle()
      const spoken = voices.spoken.length
      if (when.startsWith('while')) expect(spoken).toBe(1)
      for (let time = 0; time < 3; time += 1) {
        await hoursPass(world.db, 1, ['event'])
        await world.tick()
      }
      // Not one more word in her voice.
      expect(voices.spoken).toHaveLength(spoken)
      expect(await seeReading(arjun, id)).toEqual({ ok: false, error: 'not_found' })
      expect(await readingsIn(arjun, circle)).toEqual([])
      expect([...world.files.stored]).toEqual([])
      // Open screens hear for a day which reading went, and that says nothing else.
      await hoursPass(world.db, 25, ['change'])
      await world.tick()
      expect(JSON.stringify(await everything(world))).not.toContain(id)
    },
  )

  it('also stops one that waits for tomorrow’s money', async () => {
    const { world, voices, arjun, circle, kamala } = family
    await world.db.exec(`insert into spending (day, paise) values ((now() at time zone 'Asia/Kolkata')::date, 7500)`)
    const { id } = must(await askFor(arjun, circle, { voiceOf: kamala.id }))
    await world.settle()
    expect(must(await seeReading(arjun, id)).status).toBe('daily_limit')
    must(await takeVoiceBack(kamala.call))
    await world.db.exec('truncate spending')
    await world.tick()
    expect(voices.spoken).toEqual([])
    expect(await readingsIn(arjun, circle)).toEqual([])
  })
})

it('works at once even while files can’t be removed, and those go as soon as they can', async () => {
  const { world, voices, arjun, circle, kamala, readingId } = await kamalaReads()
  world.files.stuck = true
  must(await takeVoiceBack(kamala.call))
  await world.settle()
  expect(await seeReading(arjun, readingId)).toEqual({ ok: false, error: 'not_found' })
  expect(must(await seeVoices(arjun, circle)).items).toEqual([])
  expect(must(await askFor(arjun, circle, { voiceOf: kamala.id })).voice.kind).toBe('standard')
  await world.settle()
  expect(voices.spoken.map(({ sample }) => sample !== null)).toEqual([true, false])
  world.files.stuck = false
  await world.tick()
  // Only the standard one.
  expect(world.files.stored.size).toBe(1)
})

it('leaves the readings in a standard voice, and other people’s, alone', async () => {
  const { world, arjun, circle, kamala } = await kamalaReads()
  await lends(world, arjun, [circle])
  must(await askFor(kamala.call, circle, { voiceOf: must(await arjun('seeProfile', {})).id }))
  must(await askFor(kamala.call, circle))
  await world.settle()
  must(await takeVoiceBack(kamala.call))
  await world.settle()
  expect((await readingsIn(arjun, circle)).map(({ voice }) => voice.kind).toSorted()).toEqual(['copied', 'standard'])
  expect(world.files.stored.size).toBe(3)
})

it('also removes a sample that a phone sends once more, while its link still works', async () => {
  const { world, circle, kamala } = await readingWorld()
  const promised = { kind: 'voice_sample', contentType: 'audio/wav', bytes: SAMPLE.length }
  const { mediaId, uploadUrl } = must(await startMedia(kamala.call, promised))
  world.upload(uploadUrl, SAMPLE)
  must(await finishMedia(kamala.call, mediaId))
  await world.settle()
  must(await lendVoice(kamala.call, mediaId, [circle]))
  must(await takeVoiceBack(kamala.call))
  await world.settle()
  world.upload(uploadUrl, SAMPLE)
  await hoursPass(world.db, 3)
  await world.tick()
  expect([...world.files.stored]).toEqual([])
})
