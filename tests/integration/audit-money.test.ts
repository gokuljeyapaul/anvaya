import { expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { spentIn } from '../support/letter-drafts'
import { clip } from '../support/helper'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Security audit. These pass while the hole is open: they describe what happens today. */

const LIMIT = 7500

/** Asks Appa this many questions aloud. */
async function asksAloud(world: World, call: Call, circle: { id: string }, tellerId: string, times: number) {
  must(await call('setConsent', { kind: 'ai_processing', granted: true }))
  for (let i = 0; i < times; i += 1) {
    const question = { kind: 'audio', audioId: await clip(world, call) }
    must(await ask(call, { circleId: circle.id, tellerId, question, withoutJoining: false } as never))
  }
}

it('TODAY: long recordings cost many times the daily limit, because only ten minutes are set aside', async () => {
  const world = await createWorld({ dailyLimitPaise: LIMIT })
  // An hour each. Nothing looks at how long a recording is before it is sent.
  world.ai.transcript = {
    language: 'en-IN',
    words: [{ text: 'hello', startMs: 0, endMs: 60 * 60_000 }],
  }
  const { arjun, circle } = await arjunStartsACircle(world)
  await asksAloud(world, arjun, circle, appaIn(circle), 15)
  await world.settle()

  expect(world.ai.calls.filter((call) => call === 'transcribe')).toHaveLength(15)
  // 441 rupees, where 75 is the limit.
  expect(await spentIn(world)).toBeGreaterThanOrEqual(15 * 60 * 49)
}, 30_000)

it('TODAY: one stranger with an account of their own uses up the day for every other family', async () => {
  const world = await createWorld({ dailyLimitPaise: LIMIT })
  const stranger = await newPerson(world, 'Stranger')
  const teller = { name: 'Nobody', callName: 'Nobody', language: 'ta-IN' } as const
  const theirs = must(await stranger.call('startCircle', { name: 'Only me', teller }))
  const nobody = theirs.members.find(({ name }) => name === 'Nobody')
  world.ai.transcript = { language: 'en-IN', words: [{ text: 'x', startMs: 0, endMs: 60 * 60_000 }] }
  await asksAloud(world, stranger.call, theirs, nobody?.id ?? '', 4)
  await world.settle()
  world.ai.calls.length = 0

  const { arjun, circle } = await arjunStartsACircle(world)
  await asksAloud(world, arjun, circle, appaIn(circle), 1)
  await world.settle()
  await world.tick()
  expect(world.ai.calls).toEqual([])
  const { rows } = await world.db.query(`select 1 from job where status = 'daily_limit'`)
  expect(rows.length).toBeGreaterThan(0)
})
