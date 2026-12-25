import { expect, it, vi } from 'vitest'
import {
  addSide,
  ASKED,
  asks,
  gatheredFamily,
  giveSideJudge,
  JUDGE_SIDE_PAISE,
  seeGathering,
  seeSideHint,
  TOLD,
} from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { allowsAi } from '../support/helper'
import { must } from '../support/people'
import { NOT_FOUND } from '../support/safety'
import type { World, WorldOptions } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const FAR_AWAY = 'My new car is a red one, by the way.'

async function withAYes(settings?: WorldOptions, says = true) {
  const family = await gatheredFamily(settings, { withAi: true })
  const judged = giveSideJudge(family.world.ai, says)
  family.world.ai.calls = []
  return { ...family, judged }
}
const hint = async ({ meera, threadId }: GatheredFamily) =>
  must(await seeSideHint(meera.call, threadId, FAR_AWAY)).soundsLikeItsOwn
const callsOf = ({ ai }: World) => ai.calls.filter((name) => name === 'judge_side').length

/** Everything in the database, but for how Postgres itself keeps it. */
async function allThatIsKept({ db }: World): Promise<string> {
  const { rows } = await db.query<{ name: string }>(
    `select quote_ident(tablename) as name from pg_tables where schemaname = 'public'`,
  )
  const kept: unknown[] = []
  for (const { name } of rows) kept.push((await db.query(`select * from ${name}`)).rows)
  return JSON.stringify(kept)
}

it.each([true, false])('says whether words sound like a story of their own: %s', async (says) => {
  const family = await withAYes(undefined, says)
  expect(await hint(family)).toBe(says)
  expect(family.judged).toEqual([{ about: [ASKED, TOLD], side: FAR_AWAY }])
})

it('keeps nothing, and stands in nobody’s way', async () => {
  const family = await withAYes()
  const { world, meera, threadId } = family
  expect(await hint(family)).toBe(true)
  await world.settle()
  expect(await allThatIsKept(world)).not.toContain('red one')
  expect(must(await seeGathering(meera.call, threadId)).threads).toHaveLength(1)
  expect(must(await addSide(meera.call, threadId, FAR_AWAY))).toMatchObject({ text: FAR_AWAY })
  expect(must(await seeGathering(meera.call, threadId)).threads).toHaveLength(2)
})

it('without their yes to AI there is none, and nothing is asked', async () => {
  const family = await withAYes()
  await allowsAi(family.meera.call, false)
  expect(await hint(family)).toBe(false)
  expect(callsOf(family.world)).toBe(0)
})

it('what was asked and told before a yes is never compared, even after one', async () => {
  const family = await gatheredFamily()
  const judged = giveSideJudge(family.world.ai)
  for (const { call } of [family.arjun, family.appa, family.meera]) await allowsAi(call)
  await family.world.settle()
  expect(await hint(family)).toBe(false)
  expect(judged).toEqual([])
})

it('nobody’s words are compared without a yes of their own', async () => {
  const family = await withAYes()
  await allowsAi(family.appa.call, false)
  await hint(family)
  expect(family.judged.map(({ about }) => about)).toEqual([[ASKED]])
  await allowsAi(family.arjun.call, false)
  expect(await hint(family)).toBe(false)
  expect(callsOf(family.world)).toBe(1)
})

it('there is none when the service is down, and no error either', async () => {
  const family = await withAYes()
  family.world.ai.broken.add('judge_side')
  expect(await hint(family)).toBe(false)
  must(await addSide(family.meera.call, family.threadId, FAR_AWAY))
})

it('comes out of their own share of the money for AI, and ends with it', async () => {
  const family = await withAYes({ dailySharePaise: JUDGE_SIDE_PAISE })
  expect(await hint(family)).toBe(true)
  expect(await hint(family)).toBe(false)
  expect(callsOf(family.world)).toBe(1)
})

it('is only about something that they can add a side to', async () => {
  const { arjun, appa, meera, circle, judged } = await withAYes()
  const { id } = must(await asks(arjun.call, circle, appa, 'Were you afraid?')).thread
  expect(await seeSideHint(meera.call, id, FAR_AWAY)).toEqual(NOT_FOUND)
  expect(must(await seeSideHint(arjun.call, id, FAR_AWAY))).toEqual({ soundsLikeItsOwn: false })
  expect(judged).toEqual([])
})
