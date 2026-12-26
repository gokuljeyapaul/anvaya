import { AiFailed, STILL_LISTENING } from '../../api/src/integrations/ports'
import { expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { closeAccount } from '../support/closing'
import { leaveCircle, PASSWORD, relativeIn, removeMember, send, setRole } from '../support/circles'
import { daysPass } from '../support/housekeeping'
import { goingTo, has, writeTo } from '../support/letters'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { appaTellsAStory, cousinIn, must, storyIn } from '../support/people'
import { kamalaReads, seeReading, seeVoices } from '../support/readings'
import {
  BAD,
  block,
  CHILD,
  found,
  holdBack,
  mark,
  NOT_FOUND,
  picturePost,
  report,
  safeFamily,
  takeBackReport,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { createPost, deletePost, seePost, seesIn, sharePostWith, writes } from '../support/timelines'
import { createWorld } from '../support/world'

/** Little enough to be shared, but not nothing: one report of it as intimate keeps it closed. */
const SLIGHT = `The house is sold ${mark('intimate', 0.1)}`

const sound = (family: SafeFamily, seconds: number) =>
  sends(family.world, family.arjun.call, wav(seconds), { kind: 'voice', contentType: 'audio/wav' })

/** Gives back how often it was listened to. */
function listensFor({ world }: SafeFamily, seconds: number): () => number {
  let times = 0
  world.safety.listen = () => {
    times++
    return Promise.resolve({ text: 'and so we came to Chennai', seconds })
  }
  return () => times
}

it('a letter that was read is there again once its report is taken back, though somebody left meanwhile', async () => {
  const { world, arjun, meera, circle } = await safeFamily()
  const { id } = must(await writeTo(arjun.call, circle, meera, SLIGHT))
  await world.settle()
  expect((await has(meera.call)).letters).toEqual([SLIGHT])
  const mine = must(await report(meera.call, { kind: 'letter', id }, 'intimate'))
  must(await leaveCircle(meera.call, circle))
  must(await takeBackReport(meera.call, mine.id))
  expect((await has(meera.call)).letters).toEqual([SLIGHT])
  expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
})

it('its sender isn’t told that a letter which had come is on its way again', async () => {
  const { world, arjun, meera, circle } = await safeFamily()
  const { id } = must(await writeTo(arjun.call, circle, meera, SLIGHT))
  await world.settle()
  must(await report(meera.call, { kind: 'letter', id }, 'intimate'))
  expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
})

it('a picture that may be of a child is kept even when it is deleted before anybody has looked', async () => {
  const family = await safeFamily()
  const { world, arjun } = family
  const letGo = holdBack(family)
  const { postId, mediaId } = await picturePost(family, CHILD)
  const [kept] = (await world.db.query<{ path: string }>('select path from media where id = $1', [mediaId])).rows
  must(await deletePost(arjun.call, postId))
  letGo()
  await world.settle()
  await world.tick()
  const cases = await world.db.query('select 1 from child_case')
  expect(cases.rows).toHaveLength(1)
  expect([...world.files.stored]).toContain(kept?.path)
})

it('whoever blocked somebody no longer hears things read in their voice, nor is offered it', async () => {
  const { world, circle, kamala, readingId } = await kamalaReads()
  const meera = await relativeIn(world, circle, 'Meera')
  must(await seeReading(meera.call, readingId))
  must(await block(meera.call, kamala))
  expect(must(await seeVoices(meera.call, circle)).items).toEqual([])
  expect(await seeReading(meera.call, readingId)).toEqual(NOT_FOUND)
})

it('a story of nine minutes is checked the same day, and paid for once', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  const times = listensFor(family, 540)
  const mediaId = await sound(family, 540)
  const id = await writes(arjun.call, 'How we came to Chennai', [circle], { mediaIds: [mediaId] })
  await world.settle()
  must(await seePost(meera.call, id))
  expect(times()).toBe(1)
})

it('nobody can use up everybody’s money for the day with one long recording', async () => {
  const family = await safeFamily({ safetyDailyLimitPaise: 1000, safetyPersonDailyPaise: 100 })
  const { world, arjun, meera, circle } = family
  listensFor(family, 1200)
  const mediaId = await sound(family, 598)
  // It may also be refused as too long.
  await createPost(arjun.call, { text: null, mediaIds: [mediaId], circleIds: [circle.id] })
  await world.settle()
  await writes(meera.call, 'Good morning', [circle])
  await world.settle()
  expect(await seesIn(arjun.call, circle)).toContain('Good morning')
  expect(await seesIn(family.appa.call, circle)).toContain('Good morning')
})

it('a check that the service never finishes ends after a day as one that nobody could do', async () => {
  const family = await safeFamily()
  const { world, arjun, circle } = family
  world.safety.listen = () => Promise.reject(new AiFailed(STILL_LISTENING, { charged: true, next: 'retry' }))
  const mediaId = await sound(family, 5)
  const id = await writes(arjun.call, 'Listen', [circle], { mediaIds: [mediaId] })
  for (let day = 0; day < 2; day++) {
    await daysPass(world, 1)
    await world.tick()
  }
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
})

it('a story that was reported is gone from kept words, readings and lists for whoever reported it', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()
  const { id: turnId } = await storyIn(asked)
  must(await asked.arjun('confirmSpeaker', { turnId }))
  const cousin = await cousinIn(world, asked.circle)
  must(await cousin('keepWord', { turnId, word: 0 }))
  expect(await found(cousin, asked.circle)).toContain(turnId)
  must(await report(cousin, { kind: 'turn', id: turnId }))
  expect(await found(cousin, asked.circle)).not.toContain(turnId)
  for (const answer of [await cousin('play', { turnId }), await cousin('seeShow', { turnId })])
    expect(answer).toEqual(NOT_FOUND)
})

it('a recording that is too long for a day’s share is refused or held, and never paid for again and again', async () => {
  const family = await safeFamily()
  const { world, arjun, circle } = family
  const times = listensFor(family, 660)
  const mediaId = await sound(family, 660)
  const shared = await createPost(arjun.call, { text: null, mediaIds: [mediaId], circleIds: [circle.id] })
  for (let day = 0; day < 3; day++) {
    await daysPass(world, 1)
    await world.tick()
  }
  expect(times()).toBeLessThanOrEqual(1)
  if (shared.ok) expect(must(await seePost(arjun.call, shared.data.id))).toMatchObject({ check: { status: 'held' } })
})

it.each<[string, (family: SafeFamily) => Promise<{ ok: boolean }>]>([
  ['leave', ({ meera, circle }) => leaveCircle(meera.call, circle)],
  ['be taken out', ({ arjun, meera, circle }) => removeMember(arjun.call, circle, meera.id)],
  [
    'throw out whoever wrote it',
    async ({ arjun, meera, circle }) => {
      must(await setRole(arjun.call, circle, meera.id, 'core'))
      return removeMember(meera.call, circle, arjun.id)
    },
  ],
  ['close their account', ({ meera }) => closeAccount(meera.call, { password: PASSWORD })],
])('whoever has a letter that was reported can still %s', async (_, go) => {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  const { id } = must(await writeTo(arjun.call, circle, meera, SLIGHT))
  await world.settle()
  await world.tick()
  must(await report(meera.call, { kind: 'letter', id }, 'intimate'))
  must((await go(family)) as Result<object>)
  expect(world.problems).toEqual([])
})

it('something held or reported answers exactly like something that never was', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const held = await writes(arjun.call, `No ${BAD}`, [circle])
  const reported = await writes(arjun.call, SLIGHT, [circle])
  must(await report(appa.call, { kind: 'post', id: reported }, 'intimate'))
  const { id: letterId } = must(await writeTo(arjun.call, circle, meera, `No ${BAD}`))
  await world.settle()
  const never = crypto.randomUUID()
  const mine = { title: 'Mine', text: null, happened: null, circleIds: [] }
  for (const postId of [held, reported, never]) {
    expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
    expect(await report(meera.call, { kind: 'post', id: postId })).toEqual(NOT_FOUND)
    expect(await sharePostWith(meera.call, postId, circle, 'made-up')).toEqual(NOT_FOUND)
    const memory = { ...mine, things: [{ kind: 'post', id: postId }] }
    expect(await send(meera.call, 'createMemory', memory)).toEqual({ ok: false, error: 'invalid_request' })
  }
  for (const id of [letterId, never]) {
    expect(await send(meera.call, 'seeLetter', { letterId: id })).toEqual(NOT_FOUND)
    expect(await send(meera.call, 'removeLetter', { letterId: id })).toEqual(NOT_FOUND)
    expect(await send(meera.call, 'readLetterIn', { letterId: id, language: 'ta-IN' })).toEqual(NOT_FOUND)
  }
  expect(await has(meera.call)).toEqual({ letters: [], coming: 0 })
})
