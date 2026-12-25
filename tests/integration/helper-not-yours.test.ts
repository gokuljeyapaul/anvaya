import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import { allowsAi, clip, endHelper, household, readyToSend, startHelper, talksToHelper } from '../support/helper'
import { records, waitingIn } from '../support/helper'
import type { Household, Turn } from '../support/helper'
import { everything } from '../support/housekeeping'
import { has, letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'
import { expectProblem } from '../support/problems'
import { answerTo, everythingIn } from '../support/requests'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Household
beforeEach(async () => {
  world = await letterWorld()
  family = await household(world)
})

const onHerOtherPhone = async () => {
  const call = world.browser()
  must(await call('signIn', { email: 'kamala@example.com', password: PASSWORD }))
  return call
}

/** Somebody, and a conversation that isn't theirs to talk in, though it may well exist. */
interface Try {
  who: Call
  conversationId: string
}
async function triesAt(theirs: string): Promise<Record<string, Try>> {
  const { call: stranger } = await newPerson(world, 'Mallory')
  await allowsAi(stranger)
  await allowsAi(family.arjun.call)
  const ended = must(await startHelper(family.arjun.call)).conversationId
  must(await endHelper(family.arjun.call, ended))
  return {
    'a stranger’s': { who: stranger, conversationId: theirs },
    'a relative’s': { who: family.arjun.call, conversationId: theirs },
    'her own, on another phone': { who: await onHerOtherPhone(), conversationId: theirs },
    'one that is over': { who: family.arjun.call, conversationId: ended },
    'one that never was': { who: family.arjun.call, conversationId: crypto.randomUUID() },
  }
}

it('talking in a conversation that isn’t yours, is over or never was gets one and the same answer', async () => {
  const talking = await talksToHelper(world, family.paati.call)
  const pendingId = waitingIn(await readyToSend(world, talking))
  const tries = await triesAt(talking.conversationId)
  const calls = world.ai.calls.length
  const answers = new Map<string, unknown>()
  for (const [whose, { who, conversationId }] of Object.entries(tries)) {
    // All of it is right, even what only she could know, so only whose it is can make a difference.
    const turns: Turn[] = [
      { kind: 'said', audioId: await clip(world, who), pendingId },
      { kind: 'recording', audioId: await records(world, who) },
      { kind: 'choice', personId: family.arjun.id },
      { kind: 'tap', pendingId, yes: true },
      { kind: 'tap', pendingId, yes: false },
    ]
    const before = await everything(world)
    for (const turn of turns) {
      const answer = await answerTo(world, who, 'tellHelper', { conversationId, turn })
      await expectProblem(answer.clone(), 404, 'not_found')
      answers.set(`${whose}: ${JSON.stringify(turn.kind)}`, await everythingIn(answer))
    }
    await world.settle()
    expect(await everything(world), whose).toEqual(before)
  }
  const [first] = answers.values()
  for (const [which, answer] of answers) expect(answer, which).toEqual(first)
  expect(world.ai.calls).toHaveLength(calls)

  // Hers went on as if nothing had happened, and waits for her.
  must(await talking.tell({ kind: 'tap', pendingId, yes: true }))
  expect((await has(family.arjun.call)).letters).toHaveLength(1)
})

it('what isn’t in the right shape is refused the same way, whether or not there is a conversation', async () => {
  const { conversationId: hers } = await talksToHelper(world, family.paati.call)
  const tries = { ...(await triesAt(hers)), 'her own': { who: family.paati.call, conversationId: hers } }
  const before = await everything(world)
  for (const [whose, { who, conversationId }] of Object.entries(tries)) {
    for (const said of [
      {},
      { turn: { kind: 'tap', yes: true } },
      { turn: { kind: 'tap', pendingId: hers, yes: 'true' } },
    ]) {
      const answer = await answerTo(world, who, 'tellHelper', { conversationId, ...said })
      expect(answer.status, whose).toBe(400)
      await expectProblem(answer, 400, 'invalid_request')
    }
  }
  expect(await everything(world)).toEqual(before)
})

it('ending a conversation that isn’t yours, is over or never was is not_found, and changes nothing', async () => {
  const talking = await talksToHelper(world, family.paati.call)
  const pendingId = waitingIn(await readyToSend(world, talking))
  const tries = await triesAt(talking.conversationId)
  const before = await everything(world)
  const answers: unknown[] = []
  for (const { who, conversationId } of Object.values(tries)) {
    const answer = await answerTo(world, who, 'endHelper', { conversationId })
    await expectProblem(answer.clone(), 404, 'not_found')
    answers.push(await everythingIn(answer))
  }
  expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1)
  expect(await everything(world)).toEqual(before)
  expect((await answerTo(world, family.paati.call, 'endHelper', talking)).status).toBe(204)
  expect(await talking.tell({ kind: 'tap', pendingId, yes: true })).toEqual({ ok: false, error: 'not_found' })
  expect(await endHelper(family.paati.call, talking.conversationId)).toEqual({ ok: false, error: 'not_found' })
  expect((await has(family.arjun.call)).letters).toEqual([])
})

it('her own is over after 10 minutes, and then there is nothing to end', async () => {
  const { conversationId } = await talksToHelper(world, family.paati.call)
  world.clock.pass({ minutes: 10, seconds: 1 })
  const before = await everything(world)
  expect(await endHelper(family.paati.call, conversationId)).toEqual({ ok: false, error: 'not_found' })
  expect(await everything(world)).toEqual(before)
})
