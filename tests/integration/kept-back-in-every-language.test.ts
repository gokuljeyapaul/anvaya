import { describe, expect, it, vi } from 'vitest'
import { createChild } from '../support/children'
import { send } from '../support/circles'
import { allowAi, catchUp, draftWorld, readLetterIn, seeLetterIn, times } from '../support/letter-drafts'
import { seeLetter, sendLetter, twoWriters } from '../support/letters'
import { askFor, readingsIn } from '../support/readings'
import { cardFor, records, replies, talkers, turnFor } from '../support/own-language'
import type { SeenThread, Talkers } from '../support/own-language'
import { allowChild, keepChildOut } from '../support/parents'
import { must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 30.12: what AI made out of something for a child goes with it. */
vi.setConfig({ testTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }
const HELLO = { language: 'en-IN' as const, words: [{ text: 'Hello?', startMs: 0, endMs: 400 }] }

async function asked(isSpoken: boolean) {
  const world = await createWorld()
  const family = await talkers(world)
  world.ai.transcript = HELLO
  const child = must(await createChild(family.arjun, family.circle))
  const question = isSpoken ? await records(world, family.arjun) : QUESTION
  const input = { circleId: family.circle.id, tellerId: family.appaId, question, withoutJoining: false }
  const more = { ...input, forChildId: child.id }
  const { id } = must(await send<{ thread: SeenThread }>(family.arjun, 'ask', more)).thread
  return { world, family, child, id }
}
const opens = async (world: World, url: string | undefined) => (await world.files.open(url ?? '')) !== null
const isSeenBy = async ({ appa, meera, circle }: Talkers, id: string) =>
  JSON.stringify([
    await send(appa, 'seeThread', { threadId: id }),
    (await cardFor(appa, circle, id)) ?? null,
    await send(meera.call, 'seeGathering', { threadId: id }),
  ])

describe('a question that was read aloud in their language', () => {
  it.each([false, true])(
    'is gone with its sound and words once the child is kept out, spoken: %s',
    async (isSpoken) => {
      const { world, family, child, id } = await asked(isSpoken)
      await world.settle()
      const question = await turnFor(family.appa, id)
      const aloud = question.readAloud?.url
      const own = isSpoken ? must(await family.appa('play', { turnId: question.id })).url : null
      expect(await opens(world, aloud)).toBe(true)
      must(await keepChildOut(family.arjun, child.id, family.circle))
      await world.settle()
      await world.tick()
      expect(await opens(world, aloud)).toBe(false)
      if (own !== null) expect(await opens(world, own)).toBe(false)
      expect((await family.appa('play', { turnId: question.id })).ok).toBe(false)
      for (const isAgain of [false, true]) {
        if (isAgain) must(await allowChild(family.arjun, child.id, family.circle))
        const seen = await isSeenBy(family, id)
        for (const what of [QUESTION.text, 'Hello?', 'Kuttima']) expect(seen).not.toContain(what)
      }
      // It stays its author's own.
      expect((await turnFor(family.arjun, id)).id).toBe(question.id)
      expect(world.problems).toEqual([])
    },
  )

  it('and one that was kept back before AI had come to it is never read to them', async () => {
    const { world, family, child, id } = await asked(true)
    must(await keepChildOut(family.arjun, child.id, family.circle))
    await world.settle()
    await world.tick()
    must(await allowChild(family.arjun, child.id, family.circle))
    await world.settle()
    expect(await isSeenBy(family, id)).not.toContain('Hello?')
  })
})

it('a story that answered it stays with whoever told it, and is read to others without the child', async () => {
  const { world, family, child, id } = await asked(false)
  await allowAi(family.appa)
  const story = await replies(family.appa, id, { kind: 'text', text: 'There were many.' })
  must(await family.arjun('confirmSpeaker', { turnId: story.id }))
  await world.settle()
  must(await keepChildOut(family.arjun, child.id, family.circle))
  await world.settle()
  expect((await turnFor(family.appa, id, 'story')).id).toBe(story.id)
  await allowAi(family.meera.call)
  must(await askFor(family.meera.call, family.circle, { what: { kind: 'story', turnId: story.id }, language: 'ta-IN' }))
  await world.settle()
  const everything = JSON.stringify([await readingsIn(family.meera.call, family.circle), await isSeenBy(family, id)])
  expect(everything).not.toContain('Kuttima')
  expect(everything).not.toContain(child.id)
  expect(everything).not.toContain(QUESTION.text)
})

describe('a letter for the child, in another language', () => {
  async function written(sendAs: 'now' | 'post') {
    const world = await draftWorld()
    const family = await twoWriters(world)
    await allowAi(family.arjun.call)
    await allowAi(family.meera.call)
    const child = must(await createChild(family.arjun.call, family.circle))
    const letter = { to: { personId: family.meera.id }, text: 'She drew you a mango', sendAs, forChildId: child.id }
    const { id } = must(await sendLetter(family.arjun.call, family.circle, letter))
    return { world, family, child, id }
  }

  it('that has landed is still translated for its reader, and nothing of it says whose it was', async () => {
    const { world, family, child, id } = await written('now')
    must(await keepChildOut(family.arjun.call, child.id, family.circle))
    must(await readLetterIn(family.meera.call, id, 'ta-IN'))
    await catchUp(world)
    const seen = [await seeLetterIn(family.meera.call, id, 'ta-IN'), await seeLetter(family.meera.call, id)]
    expect(seen).toMatchObject([{ ok: true, data: { text: '[ta-IN] She drew you a mango' } }, { ok: true }])
    expect(JSON.stringify([seen, world.helpers.asked])).not.toContain('Kuttima')
  })

  it('that was stopped on its way is translated for nobody but its sender, also after a new yes', async () => {
    const { world, family, child, id } = await written('post')
    must(await keepChildOut(family.arjun.call, child.id, family.circle))
    must(await allowChild(family.arjun.call, child.id, family.circle))
    world.clock.pass({ days: 30 })
    await world.tick()
    expect(await readLetterIn(family.meera.call, id, 'ta-IN')).toEqual(NOT_FOUND)
    await catchUp(world)
    expect(times(world.helpers, 'translate_letter')).toBe(0)
    expect(await seeLetterIn(family.meera.call, id, 'ta-IN')).toEqual(NOT_FOUND)
  })
})
