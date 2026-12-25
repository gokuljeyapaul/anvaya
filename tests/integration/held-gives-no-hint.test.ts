import { afterEach, beforeEach, expect, it } from 'vitest'
import { TOOTH_STORY } from '../../api/src/integrations/fake/ai'
import { seeShelf, shelves, withAChild } from '../support/children'
import { relativeIn, setRole } from '../support/circles'
import type { Someone } from '../support/circles'
import { createMemory, put, putsIn, seeMemory } from '../support/memories'
import { appaIn, appaTellsAStory, ask, must, QUESTION, storyIn } from '../support/people'
import {
  BAD,
  block,
  found,
  NOT_FOUND,
  picturePost,
  postOf,
  report,
  safeFamily,
  takeBackReport,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { recordsFor } from '../support/sounds'
import { seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

/** SPEC 21.4, 21.6, 21.16 and 21.18: nobody but its author can tell that something is held or closed, or who did that. */

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

const says = (text: string) => ({ kind: 'text', text }) as const
const asks = async (asker: Someone, teller: Someone, text: string) =>
  must(
    await ask(asker.call, {
      circleId: family.circle.id,
      tellerId: teller.id,
      question: says(text),
      withoutJoining: false,
    }),
  ).thread.id

it.each<[string, (by: Someone, of: Someone, postId: string) => Promise<{ ok: boolean }>]>([
  ['blocks whoever wrote it', (by, of) => block(by.call, of)],
  ['reports it', (by, _of, postId) => report(by.call, postOf(postId))],
])('what is in Meera’s memory stays there for everybody else when she %s', async (_, act) => {
  const { world, arjun, meera, appa, circle } = family
  const postId = await writes(arjun.call, 'The old house', [circle])
  await world.settle()
  const things = [put('post', postId)]
  const { id } = must(await createMemory(meera.call, { title: 'Home', circleIds: [circle.id], things }))
  await world.settle()
  must((await act(meera, arjun, postId)) as never)
  await world.settle()
  expect(must(await seeMemory(meera.call, id)).things).toEqual([])
  // Anybody can see that the post is still there, so a gap in her memory would tell them, and him, what she did.
  for (const { call } of [arjun, appa]) {
    must(await seePost(call, postId))
    expect.soft(putsIn(must(await seeMemory(call, id)))).toEqual(things)
  }
})

it('whoever asked isn’t shown a reply to a story that they can’t hear', async () => {
  const { world, arjun, meera, circle } = family
  const threadId = await asks(arjun, meera, 'What did you see?')
  await world.settle()
  const before = await found(arjun.call, circle)
  must(await meera.call('reply', { threadId, said: says(`This ${BAD}`) }))
  await world.settle()
  expect(await found(arjun.call, circle)).toBe(before)
  await meera.call('reply', { threadId, said: says('Did you like it?') })
  await world.settle()
  const { turns } = must(await arjun.call('seeThread', { threadId }))
  expect(turns.map(({ kind }) => kind)).not.toContain('reply')
})

it('whoever was asked isn’t shown what follows a question that they can’t hear', async () => {
  const { world, arjun, meera, circle } = family
  const before = await found(meera.call, circle)
  const threadId = await asks(arjun, meera, `Why did you ${BAD}`)
  await arjun.call('reply', { threadId, said: says('Are you there?') })
  await world.settle()
  expect(await found(meera.call, circle)).toBe(before)
})

it('a question that had to wait comes to the top of the list when it can be seen', async () => {
  const { world, arjun, meera, appa, circle } = family
  const look = world.safety.look
  world.safety.look = (part) =>
    part.kind === 'words' && part.text === 'The first?' ? Promise.reject(new Error('Down')) : look(part)
  await asks(arjun, meera, 'The first?')
  await asks(appa, meera, 'The second?')
  await world.settle()
  world.problems.length = 0
  const questions = async () =>
    must(await meera.call('seeThreads', { circleId: circle.id })).items.map(({ question }) => question)
  expect(await questions()).toEqual(['The second?'])
  world.safety.look = look
  await world.db.query('update safety_check set next_try_at = now()')
  await world.tick()
  expect(await questions()).toEqual(['The first?', 'The second?'])
})

it('asking Appa again looks as before while the story he told is held', async () => {
  const world = await createWorld()
  world.ai.transcript = { ...TOOTH_STORY, words: [{ text: `Threat${BAD}`, startMs: 0, endMs: 500 }] }
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  await expect(storyIn(asked)).rejects.toThrow('no story')
  const { arjun, circle } = asked
  const again = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
  // Without a private link, Arjun would know that Appa had told something.
  expect(must(await ask(arjun, again)).linkUrl).toContain('/answer#')
})

it('a story that others closed is on no shelf, and there again once they take that back', async () => {
  const world = await createWorld()
  const { arjun, meera, circle, child, storyId } = await withAChild(world)
  const ravi = await relativeIn(world, circle, 'Ravi')
  await shelves(meera.call, child.id, storyId)
  const what = { kind: 'turn', id: storyId } as const
  must(await report(arjun.call, what))
  const { id } = must(await report(ravi.call, what))
  await world.settle()
  expect.soft(must(await seeShelf(meera.call, child.id)).items).toEqual([])
  must(await takeBackReport(ravi.call, id))
  expect(must(await seeShelf(meera.call, child.id)).items).toMatchObject([{ turnId: storyId, isOpen: true }])
})

it('whoever runs the circle can’t find out by taking it out that others closed a post', async () => {
  const { world, arjun, meera, appa, circle } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  const postId = await writes(kavya.call, 'We sold the house', [circle])
  await world.settle()
  for (const { call } of [meera, appa]) must(await report(call, postOf(postId)))
  await world.settle()
  expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
  const input = { circleId: circle.id, postId }
  expect(await arjun.call('takeOutPost', input as never)).toEqual(NOT_FOUND)
  // Whoever reported it knows of it.
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  must(await meera.call('takeOutPost', input as never))
})

it('a story that others closed answers like one that is gone, whatever its asker tries', async () => {
  const { world, arjun, meera, appa, circle } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  const threadId = await asks(arjun, meera, 'What did you see?')
  const { id } = must(await meera.call('reply', { threadId, said: says('The sea') }))
  await world.settle()
  must(await arjun.call('confirmSpeaker', { turnId: id }))
  for (const { call } of [kavya, appa]) must(await report(call, { kind: 'turn', id }))
  await world.settle()
  for (const turnId of [id, crypto.randomUUID()] as (typeof id)[]) {
    const which = turnId === id ? 'closed' : 'gone'
    expect.soft(await arjun.call('confirmSpeaker', { turnId }), which).toEqual(NOT_FOUND)
    expect.soft(await arjun.call('directShow', { turnId, status: 'off', keepScenes: [] }), which).toEqual(NOT_FOUND)
    expect.soft(await arjun.call('takeOutStory', { circleId: circle.id, turnId }), which).toEqual(NOT_FOUND)
    expect.soft(await arjun.call('seeShow', { turnId }), which).toEqual(NOT_FOUND)
    expect.soft(await arjun.call('keepWord', { turnId, word: 0 }), which).toEqual(NOT_FOUND)
  }
})

it('a phone that sends a story again while it is held still gets that story back', async () => {
  const { world, arjun, meera } = family
  const threadId = await asks(arjun, meera, 'What did you see?')
  world.safety.hears = `This ${BAD}`
  const audioId = await recordsFor(world, meera.call, { minutes: 0.1 })
  const said = { kind: 'audio', audioId } as const
  const first = must(await meera.call('reply', { threadId, said }))
  await world.settle()
  expect(must(await meera.call('reply', { threadId, said })).id).toBe(first.id)
})

const authorOf = async ({ arjun }: SafeFamily, { postId, mediaId }: Pictured) => ({
  post: JSON.stringify(must(await seePost(arjun.call, postId))).replaceAll(/"[0-9a-f-]{36}"|"\d{4}-[^"]*"/g, '"-"'),
  picture: await arjun.call('seeMedia', { mediaId }),
})
type Pictured = Awaited<ReturnType<typeof picturePost>>

it('its author can’t tell a child case from an ordinary report, and opens the picture in neither', async () => {
  const { world, arjun, meera, appa } = family
  const [child, ordinary] = [await picturePost(family, 'a garden'), await picturePost(family, 'the lake')]
  must(await arjun.call('seeMedia', { mediaId: child.mediaId }))
  must(await report(meera.call, postOf(child.postId), 'child_sexual'))
  for (const { call } of [meera, appa]) must(await report(call, postOf(ordinary.postId), 'other'))
  await world.settle()
  const [one, other] = [await authorOf(family, child), await authorOf(family, ordinary)]
  expect(one.picture).toEqual(NOT_FOUND)
  expect(one).toEqual(other)
})

it('its author still opens a picture that is only being checked, and reads their own words when they are held', async () => {
  const { world, arjun, circle } = family
  const held = await writes(arjun.call, `Look ${BAD}`, [circle])
  await world.settle()
  must(await seePost(arjun.call, held))
  world.safety.broken.add('look')
  const { mediaId } = await picturePost(family, 'the garden')
  must(await arjun.call('seeMedia', { mediaId }))
})
