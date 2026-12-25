import { afterEach, expect, it, vi } from 'vitest'
import { DatabaseFailed } from '../../api/src/integrations/supabase/failed'
import { report } from '../../api/src/worker/log'
import { createChild, leaveView, openView, seeStory, seeView, shelves } from '../support/children'
import { tellsAStory, updateChild, withAChild } from '../support/children'
import { PASSWORD, relativeIn } from '../support/circles'
import { asPrinted } from '../support/housekeeping'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
afterEach(() => vi.restoreAllMocks())

const CHILD = { name: 'Chinnamani', ageBand: '10-12', iAmTheirGuardian: true }

/** Everything that any AI is given from now on. */
function hearsAll({ ai }: World): unknown[] {
  const given: unknown[] = []
  for (const port of Object.values(ai).filter((one) => typeof one === 'object' && one !== null)) {
    for (const [name, work] of Object.entries(port as Record<string, unknown>)) {
      if (typeof work !== 'function') continue
      const listen = (...input: unknown[]) => {
        given.push(...input)
        return (work as (...input: unknown[]) => unknown)(...input)
      }
      Object.assign(port, { [name]: listen })
    }
  }
  return given
}

/** Everything that goes to a terminal, which is where the log of the live app comes from. */
function readsTheLog(): unknown[] {
  const lines: unknown[] = []
  for (const how of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, how).mockImplementation((...words: unknown[]) => void lines.push(...words))
  }
  return lines
}

function expectNobodyNamed(said: unknown[]): void {
  expect(said.length).toBeGreaterThan(0)
  expect(asPrinted(said)).not.toContain(CHILD.name)
  expect(asPrinted(said)).not.toMatch(/\b10-12\b/)
}

it('a child’s nickname and age group reach no AI, no email and no log', async () => {
  const world = await createWorld()
  const family = await withAChild(world)
  const { call } = family.meera
  const [given, log, sent] = [hearsAll(world), readsTheLog(), world.email.sent.length]

  const child = must(await createChild(call, family.circle, CHILD))
  const { storyId } = await tellsAStory(world, family)
  await shelves(call, child.id, storyId)
  await relativeIn(world, family.circle, 'Kavya')
  must(await openView(call, child.id))
  must(await seeView(call))
  must(await seeStory(call, storyId))
  must(await leaveView(call, { password: PASSWORD }))
  await world.settle()
  expectNobodyNamed(given)
  expectNobodyNamed(world.email.sent.slice(sent))
  expect([log, world.problems]).toEqual([[], []])
})

it('not even when the database fails, and repeats the whole row in its error', async () => {
  const world = await createWorld()
  const family = await withAChild(world)
  await world.db.query('alter table child add constraint broken check (false) not valid')
  expect((await createChild(family.meera.call, family.circle, CHILD)).ok).toBe(false)
  expect((await updateChild(family.meera.call, family.child.id, CHILD)).ok).toBe(false)
  expect(world.problems).toHaveLength(2)
  expect(asPrinted(world.problems)).toContain(CHILD.name)

  const log = readsTheLog()
  for (const problem of world.problems) {
    report(problem)
    report(new DatabaseFailed(problem))
  }
  expect(log).toHaveLength(4)
  expectNobodyNamed(log)
})
