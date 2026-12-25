import { expect, it } from 'vitest'
import { AiFailed, STILL_LISTENING } from '../../api/src/integrations/ports'
import { tellsAStory } from '../support/children'
import { updateProfile } from '../support/circles'
import { daysPass } from '../support/housekeeping'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { appaTellsAStory, arjunIn, arjunStartsACircle, must, storyIn } from '../support/people'
import { BAD, holdBack, NOT_FOUND, picturePost, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, createPost, deletePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

const VOICE = { kind: 'voice', contentType: 'audio/wav' } as const
const voicePost = async ({ world, arjun, circle }: SafeFamily, seconds: number) =>
  writes(arjun.call, 'Listen', [circle], { mediaIds: [await sends(world, arjun.call, wav(seconds), VOICE)] })
const listens = ({ world }: SafeFamily) => world.safety.asked.filter(({ pass }) => pass === 'listen').length

it('a recording that is too long to check is refused when it is shared, and may be kept for oneself', async () => {
  const { world, arjun, circle } = await safeFamily()
  const mediaIds = [await sends(world, arjun.call, wav(600), VOICE)]
  const shared = await createPost(arjun.call, { text: null, mediaIds, circleIds: [circle.id] })
  expect(shared).toEqual({ ok: false, error: 'too_long_to_share' })
  must(await createPost(arjun.call, { text: null, mediaIds, circleIds: [] }))
})

it('what was said is kept only until the look at it has ended, and never paid for twice', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  world.safety.hears = 'near the well'
  const look = world.safety.look
  world.safety.look = (part) =>
    part.kind === 'words' && part.text === 'near the well'
      ? Promise.reject(new AiFailed('SafetyIsDown', { charged: false, next: 'retry' }))
      : look(part)
  const id = await voicePost(family, 5)
  await world.settle()
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  world.safety.look = look
  await world.db.query(`update safety_check set next_try_at = now()`)
  await world.tick()
  must(await seePost(meera.call, id))
  expect(listens(family)).toBe(1)
  expect((await world.db.query('select 1 from safety_look where heard is not null')).rows).toEqual([])
})

it('a harmless picture that was deleted before the look is gone once that has ended', async () => {
  const family = await safeFamily()
  const { world, arjun } = family
  const letGo = holdBack(family)
  const { postId, mediaId } = await picturePost(family, 'the garden')
  const { rows } = await world.db.query<{ path: string }>('select path from media where id = $1', [mediaId])
  must(await deletePost(arjun.call, postId))
  letGo()
  await world.settle()
  await world.tick()
  expect([...world.files.stored]).not.toContain(rows[0]?.path)
  expect((await world.db.query('select 1 from safety_left')).rows).toEqual([])
})

it('what nobody could look at can be tried again by its author', async () => {
  const family = await safeFamily()
  const { world, arjun, meera } = family
  const { listen } = world.safety
  world.safety.listen = () => Promise.reject(new AiFailed(STILL_LISTENING, { charged: true, next: 'retry' }))
  const id = await voicePost(family, 5)
  await daysPass(world, 2)
  await world.tick()
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
  world.safety.listen = listen
  await world.db.query('update safety_look set listening = null')
  must(await changePost(arjun.call, id, { text: 'Listen' }))
  must(await seePost(meera.call, id))
})

it('whoever reported a name can report the next one too', async () => {
  const { arjun, meera, appa, circle } = await safeFamily()
  const nameFor = async () =>
    must(await appa.call('seeCircle', { circleId: circle.id })).members.find(({ id }) => id === arjun.id)?.name
  for (const name of ['Arjun', 'Somebody']) {
    must(await updateProfile(arjun.call, { name, language: 'en-IN', city: null, timeZone: null }))
    expect(await nameFor()).toBe(name)
    for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }))
    expect(await nameFor()).toBe('?')
  }
})

it('without money to write a story down, the check listens to it by itself', async () => {
  const world = await createWorld({ dailyLimitPaise: 0 })
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  await world.db.query('update safety_check set next_try_at = now()')
  await world.tick()
  must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
  expect(world.safety.asked.some(({ pass }) => pass === 'listen')).toBe(true)
})

it('a new city that isn’t fine is read by its owner alone', async () => {
  const { world, arjun, meera, circle } = await safeFamily()
  const city = { name: `Go away ${BAD}`, country: 'IN' }
  const mine = must(await updateProfile(arjun.call, { name: 'Arjun', language: 'en-IN', city, timeZone: null }))
  expect(mine).toMatchObject({ city, check: { status: 'held' } })
  await world.settle()
  const { members } = must(await meera.call('seeCircle', { circleId: circle.id }))
  expect(members.find(({ id }) => id === arjun.id)).toMatchObject({ name: 'Arjun', city: null })
})

it('everybody who answers through one person’s links has one part of the day together', async () => {
  const world = await createWorld({ safetyPersonDailyPaise: 60 })
  const family = await arjunStartsACircle(world)
  const arjun = { call: family.arjun, id: arjunIn(family.circle) }
  await tellsAStory(world, { arjun, circle: family.circle }, { aiAllowed: false })
  // The same words cost nothing the second time.
  await world.db.exec('truncate safety_look')
  await expect(tellsAStory(world, { arjun, circle: family.circle }, { aiAllowed: false })).rejects.toThrow('no story')
  expect(world.safety.asked.filter(({ pass }) => pass === 'listen')).toHaveLength(1)
})
