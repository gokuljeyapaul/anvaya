/** What an adversarial review tried between people, and what held. */
import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createChild } from '../support/children'
import { newPerson, relativeIn, removeMember, send, startAlone, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { aFamily } from '../support/family'
import type { Family } from '../support/family'
import { startHelper } from '../support/helper'
import { allowAi, showsPage, startDraft } from '../support/letter-drafts'
import { seeLetter, writeTo, writeToAll } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { createMemory } from '../support/memories'
import { ask, must, QUESTION } from '../support/people'
import { answerTo, REQUESTS } from '../support/requests'
import { createPost, seeCircleTimeline, seePost, seeTimeline, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 40_000, hookTimeout: 30_000 })

let world: World
let family: Family
beforeEach(async () => {
  world = await createWorld()
  family = await aFamily(world)
})

const READS = Object.entries(REQUESTS).filter(([, { asks }]) => asks.startsWith('GET '))

/** Asks for everything that can be read, with every id there is, and gives back all that was said in a 200. */
async function everythingReadBy(call: Someone['call'], ids: Record<string, string>): Promise<string[]> {
  const told: string[] = []
  for (const [name, { asks }] of READS) {
    const missing = [...asks.matchAll(/:(\w+)/g)].map(([, param = '']) => param).filter((param) => !(param in ids))
    expect([name, missing]).toEqual([name, []])
    const answer = await answerTo(world, call, name, ids)
    if (answer.status < 300) told.push(`${name} ${await answer.text()}`)
  }
  return told
}

async function idsIn({ arjun, meera, circle, threadId, storyId, postId, pictureId }: Family) {
  await allowAi(arjun)
  return {
    circleId: circle.id,
    personId: meera.id,
    threadId,
    turnId: storyId,
    postId,
    mediaId: pictureId,
    letterId: must(await writeToAll(arjun, circle, 'The mangoes came.')).id,
    memoryId: must(await createMemory(arjun, { title: 'The secret beach', circleIds: [circle.id] })).id,
    childId: must(await createChild(arjun, circle)).id,
    draftId: must(await startDraft(arjun, [await showsPage(world, arjun)])).id,
    readingId: crypto.randomUUID(),
    language: 'ta-IN',
  }
}

describe('from one circle to another', () => {
  it('a cousin who shares one post learns nothing of the other circle, whatever is asked', async () => {
    const { arjun, circle, cousins, postId } = family
    const priya = await relativeIn(world, cousins, 'Priya')
    const ids = await idsIn(family)
    await writes(family.meera.call, 'Between us in the first circle', [circle])
    const told = await everythingReadBy(priya.call, { ...ids, circleId: cousins.id })
    // It was a real look: the post in both circles is hers to see.
    expect((await seePost(priya.call, postId)).ok).toBe(true)
    expect(told.join('\n')).toContain('The beach at last')
    const secrets = [circle.id, circle.name, 'Raman', 'Between us', 'secret beach', 'mangoes', 'Kuttima', ids.threadId]
    for (const secret of secrets) {
      expect(
        told.filter((one) => one.includes(secret)),
        secret,
      ).toEqual([])
    }
    expect((await arjun('seeCircle', { circleId: circle.id })).ok).toBe(true)
  })

  it('a mark for the next page is of no use to anybody else, or for another timeline', async () => {
    const { meera, circle, cousins } = family
    const { next } = must(await seeTimeline(meera.call, { limit: 1 }))
    expect(next).not.toBeNull()
    const mark = { before: next ?? '' }
    const priya = await relativeIn(world, cousins, 'Priya')
    expect(await seeTimeline(priya.call, mark)).toMatchObject({ ok: false, error: 'invalid_request' })
    expect(await seeCircleTimeline(meera.call, circle, mark)).toMatchObject({ ok: false, error: 'invalid_request' })
  })
})

describe('after being taken out', () => {
  it('nothing of the circle can be read any more, but what was theirs or had landed', async () => {
    const { arjun, circle, meera } = family
    const ravi = await relativeIn(world, circle, 'Ravi')
    const ids = await idsIn(family)
    const before = await everythingReadBy(ravi.call, ids)
    expect(before.length).toBeGreaterThan(20)
    must(await removeMember(arjun, circle, ravi.id))
    const told = (await everythingReadBy(ravi.call, ids)).join('\n')
    for (const secret of [circle.id, circle.name, 'Meera', 'The beach at last', 'secret beach', ids.threadId]) {
      expect(told, secret).not.toContain(secret)
    }
    expect(meera.id).not.toBe(ravi.id)
  })
})

describe('an id in an unexpected place', () => {
  let stranger: Someone
  beforeEach(async () => {
    stranger = await newPerson(world, 'Somebody')
  })
  const posts = (call: Someone['call'], method: string, path: string, body = '') =>
    world.send(method, path, { cookie: world.cookieOf(call), 'content-type': 'application/json' }, body)

  it('a body can’t replace what the address says', async () => {
    const own = must(await startAlone(stranger.call, 'Mine'))
    const { circle, arjun } = family
    const body = JSON.stringify({ circleId: circle.id, name: 'Taken' })
    expect((await posts(stranger.call, 'PATCH', `/circles/${own.id}`, body)).status).toBe(200)
    expect(
      (
        await posts(
          stranger.call,
          'PATCH',
          `/circles/${circle.id}`,
          JSON.stringify({ circleId: own.id, name: 'Taken' }),
        )
      ).status,
    ).toBe(404)
    expect(must(await arjun('seeCircle', { circleId: circle.id })).name).toBe(circle.name)
  })

  it('of two that say the same name, the one that was checked is the one that is used', async () => {
    const own = must(await startAlone(stranger.call, 'Mine'))
    const { circle, meera } = family
    const letter = `"to":"everyone","text":"Boo","mediaIds":[],"sendAs":"now"`
    const twice = (one: string, two: string) => `{"circleId":"${one}",${letter},"circleId":"${two}"}`
    expect((await posts(stranger.call, 'POST', '/letters', twice(own.id, circle.id))).status).toBe(404)
    await posts(stranger.call, 'POST', '/letters', twice(circle.id, own.id))
    await posts(stranger.call, 'POST', '/letters', `{"__proto__":{"circleId":"${circle.id}"},${letter}}`)
    const { items } = must(await send<{ items: unknown[] }>(meera.call, 'seeLetters', {}))
    expect(items).toEqual([])
  })

  it('HEAD, capitals, spaces and percent signs get no further than GET', async () => {
    const { circle, postId, threadId, arjun } = family
    for (const path of [`/circles/${circle.id}`, `/posts/${postId}`, `/threads/${threadId}`]) {
      const tries = [
        path,
        path.toUpperCase().replace(/^\/[A-Z]+/, (word) => word.toLowerCase()),
        `${path}%20`,
        `${path}%00`,
        path.replace('-', '%2D'),
      ]
      for (const address of tries) {
        for (const method of ['GET', 'HEAD']) {
          const { status } = await posts(stranger.call, method, address)
          expect([method, address, status >= 400 && status < 500]).toEqual([method, address, true])
        }
      }
      expect((await posts(arjun, 'HEAD', path)).status).toBe(200)
    }
    expect(world.problems).toEqual([])
  })

  it('things of others can’t be put into something of one’s own, though their owner can', async () => {
    const { circle, storyId, arjun, meera } = family
    const own = must(await startAlone(stranger.call, 'Mine'))
    await allowAi(stranger.call)
    await allowAi(meera.call)
    const ravi = await relativeIn(world, circle, 'Ravi')
    // A new picture each time, since each has one place only.
    const picture = () => sends(world, meera.call, jpeg(), { contentType: 'image/jpeg' })
    const profile = { name: 'Meera', language: 'en-IN', city: null, timeZone: null }
    const question = { tellerId: ravi.id, question: QUESTION, withoutJoining: false }
    const postId = await writes(meera.call, 'Mine alone')
    const memory = { title: 'Hi' }
    /** All of them name something of Meera's. The circle is where whoever asks is a member. */
    const tries: Record<string, (call: Someone['call'], home: { id: string }) => Promise<{ ok: boolean }>> = {
      'a post in her circle': (call) => createPost(call, { text: 'Hi', circleIds: [circle.id] }),
      'a post with her picture': async (call) => createPost(call, { text: 'Hi', mediaIds: [await picture()] }),
      'her post in a circle': (call, { id }) => send(call, 'sharePost', { postId, circleId: id }),
      'a memory in her circle': (call) => createMemory(call, { ...memory, circleIds: [circle.id] }),
      'a memory with her picture': async (call) =>
        createMemory(call, { ...memory, things: [{ kind: 'media', id: await picture() }] }),
      'a memory with her post': (call) => createMemory(call, { ...memory, things: [{ kind: 'post', id: postId }] }),
      'a memory with a story': (call) => createMemory(call, { ...memory, things: [{ kind: 'turn', id: storyId }] }),
      'a letter to Ravi': (call, home) => writeTo(call, home as never, ravi, 'Hi'),
      'a question for Ravi': (call, { id }) => ask(call, { ...question, circleId: id }),
      'her picture as a face': async (call) => updateProfile(call, { ...profile, pictureId: await picture() }),
      'her page as a letter': async (call) => startDraft(call, [await showsPage(world, meera.call)]),
    }
    for (const [name, attempt] of Object.entries(tries)) {
      expect.soft([name, (await attempt(stranger.call, own)).ok]).toEqual([name, false])
      expect.soft([name, (await attempt(meera.call, circle)).ok]).toEqual([name, true])
    }
    expect((await arjun('seeCircle', { circleId: circle.id })).ok).toBe(true)
  })

  it('somebody else’s talk with the helper can’t be joined', async () => {
    await allowAi(family.arjun)
    await allowAi(stranger.call)
    must(await startHelper(stranger.call))
    const { conversationId } = must(await startHelper(family.arjun))
    const turn = { kind: 'text', text: 'What did Meera say?' }
    expect(await send(stranger.call, 'tellHelper', { conversationId, turn })).toMatchObject({ ok: false })
    expect(await send(stranger.call, 'endHelper', { conversationId })).toMatchObject({ ok: false, error: 'not_found' })
  })

  it('a letter to one person isn’t there for the others in the circle, not even those who run it', async () => {
    const { arjun, circle, meera } = family
    const ravi = await relativeIn(world, circle, 'Ravi')
    const letter = must(await writeTo(meera.call, circle, ravi, 'Not for Arjun'))
    expect(await seeLetter(arjun, letter.id)).toEqual({ ok: false, error: 'not_found' })
  })
})

/**
 * Ids that the router doesn't check, because only one id in each request is named in its rule. A handler has to check
 * each of these itself, so a new one has to be added here by hand, with a test of its own.
 */
it('every id that the router leaves to a handler is known', () => {
  const left: string[] = []
  for (const [name, { access, input }] of Object.entries<Endpoint>(contract)) {
    const checked = access.who === 'member' ? access.param : null
    for (const key of Object.keys(input.shape)) {
      const mayName =
        /Ids?$/.test(key) || ['to', 'things', 'who', 'what', 'voiceOf', 'said', 'question', 'turn'].includes(key)
      if (mayName && key !== checked) left.push(`${name}.${key}`)
    }
  }
  expect(left.toSorted()).toMatchInlineSnapshot(`
    [
      "answer.audioId",
      "ask.question",
      "ask.tellerId",
      "askForReading.voiceOf",
      "askForReading.what",
      "changeMember.personId",
      "changeMemory.things",
      "changeRelationship.personId",
      "createMemory.circleIds",
      "createMemory.things",
      "createPost.circleIds",
      "createPost.mediaIds",
      "endHelper.conversationId",
      "invite.who",
      "lendVoice.circleIds",
      "lendVoice.mediaId",
      "previewForChild.turnId",
      "putOnShelf.turnId",
      "removeMember.personId",
      "removePasskey.passkeyId",
      "reply.said",
      "seeChildStory.turnId",
      "seeMember.personId",
      "sendLetter.draftId",
      "sendLetter.mediaIds",
      "sendLetter.to",
      "shareMemory.circleId",
      "sharePost.circleId",
      "startLetterDraft.mediaIds",
      "takeBackInvitation.invitationId",
      "takeOffShelf.turnId",
      "tellHelper.conversationId",
      "tellHelper.turn",
      "unshareMemory.circleId",
      "unsharePost.circleId",
      "updateProfile.pictureId",
    ]
  `)
})
