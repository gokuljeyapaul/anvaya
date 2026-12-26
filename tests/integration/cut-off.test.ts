import { expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { hoursPass } from '../support/events'
import { jpeg } from '../support/made/jpeg'
import { mp4 } from '../support/made/mp4'
import { finishMedia, opens, seeMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'

/** Asked often, because it happens within a moment, and thirteen times. */
const OFTEN = { interval: 5 }
const statusOf = async (call: Call, mediaId: string) => must(await seeMedia(call, mediaId)).status

// Cloudflare ends a run that uses too much time. Nothing after that moment happens: no error, and no tidying up.
it('a video whose cleaning is always cut off waits, is tried again, is given up on, and is never shown', async () => {
  const world = await createWorld()
  const { call: meera } = await newPerson(world, 'Meera')
  let cutOff = 0
  const good = world.files.beforeWriting
  world.files.beforeWriting = () => {
    cutOff += 1
    return new Promise(() => undefined)
  }
  const film = await uploads(world, meera, mp4(), { kind: 'video', contentType: 'video/mp4' })
  must(await finishMedia(meera, film))
  await expect.poll(() => cutOff, OFTEN).toBe(1)
  expect(must(await seeMedia(meera, film))).toMatchObject({ status: 'waiting', url: null })

  // What was behind it is not held up: the very next minute gets to it.
  world.files.beforeWriting = good
  const picture = await uploads(world, meera, jpeg(), { contentType: 'image/jpeg' })
  must(await finishMedia(meera, picture))
  await world.tickAlone()
  expect(await statusOf(meera, picture)).toBe('ready')
  expect(await statusOf(meera, film)).toBe('waiting')

  world.files.beforeWriting = () => {
    cutOff += 1
    return new Promise(() => undefined)
  }
  for (let day = 0; day < 12; day += 1) {
    await hoursPass(world.db, 24, ['event'])
    const before = cutOff
    let isOver = false
    void world.tickAlone().then(() => (isOver = true))
    await expect.poll(() => isOver || cutOff > before, OFTEN).toBe(true)
  }
  // Tried again, but not for ever: every try is paid for with somebody else's minute.
  expect(cutOff).toBeGreaterThan(1)
  expect(cutOff).toBeLessThanOrEqual(10)
  expect(world.problems.length).toBeGreaterThan(0)
  const { rows } = await world.db.query('select 1 from event where set_aside_at is not null')
  expect(rows).toHaveLength(1)

  world.files.beforeWriting = good
  await world.tickAlone()
  expect(await statusOf(meera, film)).not.toBe('ready')
  expect(await opens(world, meera, film)).toBeNull()
})
