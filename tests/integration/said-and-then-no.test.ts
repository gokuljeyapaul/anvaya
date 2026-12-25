import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { allowAi } from '../support/letter-drafts'
import { cardFor, IN_TAMIL, replies, talkers, turnFor } from '../support/own-language'
import type { Talkers } from '../support/own-language'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const LAUGHED = { kind: 'text', text: 'And then she laughed.' } as const

describe('what was read aloud, after a no to AI from whoever said it', () => {
  let world: World
  let family: Talkers
  let threadId: string
  beforeEach(async () => {
    world = await createWorld()
    family = await talkers(world)
    ;({ id: threadId } = await family.asks())
    await world.settle()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const says = async (call: Call, yes: boolean) => {
    await allowAi(call, yes)
    await world.settle()
  }
  const soundOf = async (call: Call, kind: 'question' | 'story' = 'question') =>
    world.files.open((await turnFor(call, threadId, kind)).readAloud?.url ?? 'https://files.test/play/')

  it('is gone with its sound, in the thread and in the list, and comes back with a new yes', async () => {
    const { arjun, appa, circle } = family
    const url = (await turnFor(appa, threadId)).readAloud?.url ?? ''
    expect(await world.files.open(url)).not.toBeNull()

    await says(arjun, false)
    for (const call of [appa, arjun]) {
      expect(await turnFor(call, threadId)).toMatchObject({ text: QUESTION.text, readAloud: null, understanding: null })
      expect(await cardFor(call, circle, threadId)).toMatchObject({ question: QUESTION.text, readAloud: null })
    }
    expect(await world.files.open(url)).toBeNull()

    await says(arjun, true)
    expect((await turnFor(appa, threadId)).readAloud?.text).toBe(IN_TAMIL)
    expect(await soundOf(appa)).not.toBeNull()
    expect((await cardFor(appa, circle, threadId))?.readAloud?.text).toBe(IN_TAMIL)
    expect(await turnFor(arjun, threadId)).toMatchObject({ readAloud: null, understanding: null })
  })

  it('takes only their own words with it', async () => {
    const { arjun, appa } = family
    await allowAi(appa)
    await replies(appa, threadId, LAUGHED)
    await world.settle()
    expect(await soundOf(arjun, 'story')).not.toBeNull()
    await says(appa, false)
    expect(await turnFor(arjun, threadId, 'story')).toMatchObject({
      text: LAUGHED.text,
      readAloud: null,
      understanding: null,
    })
    expect(await soundOf(appa)).not.toBeNull()
  })

  it('leaves a private link with the question as it was asked', async () => {
    const fresh = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(fresh)
    await allowAi(arjun)
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    const link = fresh.browser(must(await ask(arjun, question)).linkUrl)
    await fresh.settle()
    const { readAloudUrl, ...before } = must(await link('seeQuestion', {}))
    expect(before.question).toBe(IN_TAMIL)
    expect(await fresh.files.open(readAloudUrl ?? '')).not.toBeNull()
    await allowAi(arjun, false)
    expect(must(await link('seeQuestion', {}))).toEqual({ ...before, question: QUESTION.text, readAloudUrl: null })
    expect(fresh.problems).toEqual([])
  })
})

it('a new yes before the old sound could be deleted: the new one still plays once that is done', async () => {
  const world = await createWorld()
  const { arjun, appa, asks } = await talkers(world)
  const { id } = await asks()
  await world.settle()
  world.files.stuck = true
  await allowAi(arjun, false)
  await world.settle()
  await allowAi(arjun)
  await world.settle()
  world.files.stuck = false
  for (let n = 0; n < 3; n += 1) {
    await world.tick()
    await world.settle()
  }
  const { readAloud } = await turnFor(appa, id)
  expect(readAloud?.text).toBe(IN_TAMIL)
  expect(await world.files.open(readAloud?.url ?? '')).not.toBeNull()
})
