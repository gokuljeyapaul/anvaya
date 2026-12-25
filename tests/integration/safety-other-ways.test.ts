import { expect, it } from 'vitest'
import { TOOTH_STORY } from '../../api/src/integrations/fake/ai'
import { removeMember } from '../support/circles'
import { KAVYA } from '../support/children'
import { inviteByName } from '../support/passkeys'
import { appaTellsAStory, arjunStartsACircle, appaIn, appaJoins, ask, must, QUESTION, storyIn } from '../support/people'
import { seesInvitation } from '../support/invitations'
import { BAD, badPicture, DOUBTFUL, found, NOT_FOUND, picturePost, safeFamily, seeReports } from '../support/safety'
import { seeMedia, sends } from '../support/media'
import { changeMemory, createMemory, put, seeMemory } from '../support/memories'
import { seePost, seesIn, writes } from '../support/timelines'
import { createWorld } from '../support/world'

const UNUSABLE = { ok: false, error: 'link_unusable' }

it('a private link shows no question before it is checked, and answers as if it were no link', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const question = { kind: 'text', text: `Why did you ${DOUBTFUL}` } as const
  const input = { circleId: circle.id, tellerId: appaIn(circle), withoutJoining: true }
  const { linkUrl } = must(await ask(arjun, { ...input, question }))
  await world.settle()
  expect(await world.browser(linkUrl)('seeQuestion', {})).toEqual(UNUSABLE)
  const fine = must(await ask(arjun, { ...input, question: QUESTION }))
  await world.settle()
  must(await world.browser(fine.linkUrl)('seeQuestion', {}))
  expect(world.problems).toEqual([])
})

it('nobody is emailed or shown an invitation with a name that is held', async () => {
  const { world, arjun, circle } = await safeFamily()
  const who = { kind: 'new', name: `Kamala ${BAD}`, callName: 'Paati', language: 'ta-IN' } as const
  must(await arjun.call('invite', { circleId: circle.id, email: 'kamala@example.com', who }))
  const token = await inviteByName(arjun.call, circle, `Diya ${BAD}`)
  await world.settle()
  expect(world.email.sent).toEqual([])
  expect(await seesInvitation(world.browser(), token)).toEqual(UNUSABLE)
  must(await seesInvitation(world.browser(), await inviteByName(arjun.call, circle, 'Radha')))
})

it('a reply is not there for the other one until it is checked, nor in their news', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  must(await asked.arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
  const appa = await appaJoins(world, asked)
  const before = await found(asked.arjun, asked.circle)
  const reply = { threadId: asked.thread.id, said: { kind: 'text', text: `And then ${DOUBTFUL}` } } as const
  const { id } = must(await appa('reply', reply))
  await world.settle()
  expect(await found(asked.arjun, asked.circle)).toBe(before)
  const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
  expect(turns.map((turn) => turn.id)).not.toContain(id)
})

it('a story told by voice is held like anything else, and nothing is made of it', async () => {
  const world = await createWorld()
  world.safety.hears = `I will find you ${BAD}`
  // Whoever said yes to AI is written down only once, and the check reads that.
  world.ai.transcript = { ...TOOTH_STORY, words: [{ text: `Threat${BAD}`, startMs: 0, endMs: 500 }] }
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  await expect(storyIn(asked)).rejects.toThrow('no story')
  expect(world.ai.calls.filter((one) => one !== 'transcribe')).toEqual([])
})

it('a core member takes a story out of the circle, and the one who asked and the one who told keep it', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  const { id: turnId } = await storyIn(asked)
  must(await asked.arjun('confirmSpeaker', { turnId }))
  const input = { circleId: asked.circle.id, turnId }
  must(await asked.arjun('takeOutStory', input))
  must(await asked.arjun('play', { turnId }))
  expect(await asked.arjun('takeOutStory', { ...input, turnId: crypto.randomUUID() })).toEqual(NOT_FOUND)
})

it('what is held can’t be reached through a memory, by its file, or by somebody who saw it before', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  const { postId, mediaId } = await picturePost(
    await Promise.resolve({ world, arjun, meera, appa: meera, circle }),
    BAD,
  )
  await world.settle()
  const memory = must(await createMemory(arjun.call, { title: 'The sea', circleIds: [circle.id] }))
  must(await changeMemory(arjun.call, memory.id, { title: 'The sea', things: [put('post', postId)] }))
  await world.settle()
  const seen = must(await seeMemory(meera.call, memory.id))
  expect(seen.things).toEqual([])
  for (const answer of [await seeMedia(meera.call, mediaId), await seePost(meera.call, postId)]) {
    expect(answer).toEqual(NOT_FOUND)
  }
})

it('a picture that is already in a memory is checked when the memory is shared', async () => {
  const { world, arjun, meera, circle } = await safeFamily()
  const mediaId = await sends(world, arjun.call, badPicture(), { contentType: 'image/jpeg' })
  const { id } = must(await createMemory(arjun.call, { title: 'Album', things: [put('media', mediaId)] }))
  await world.settle()
  expect(world.safety.asked).toEqual([])
  must(await arjun.call('shareMemory', { memoryId: id, circleId: circle.id }))
  await world.settle()
  expect(await seeMemory(meera.call, id)).toEqual(NOT_FOUND)
})

it('nobody is given a child’s phone or anything else by a report, and a report ends with its circle', async () => {
  const { arjun, meera, circle } = await safeFamily()
  const postId = await writes(arjun.call, 'We sold the house', [circle])
  must(await meera.call('report', { what: { kind: 'post', id: postId }, category: 'threats' }))
  must(await removeMember(arjun.call, circle, meera.id))
  expect(must(await seeReports(meera.call)).items).toHaveLength(1)
  must(await arjun.call('createChild', { circleId: circle.id, ...KAVYA } as never))
  expect(await seePost(meera.call, postId)).toEqual(NOT_FOUND)
  expect(await seesIn(arjun.call, circle)).toEqual(['We sold the house'])
})
