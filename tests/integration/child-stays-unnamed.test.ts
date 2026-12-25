import { afterEach, expect, it, vi } from 'vitest'
import { DatabaseFailed } from '../../api/src/integrations/supabase/failed'
import { report } from '../../api/src/worker/log'
import { createChild, leaveView, openView, seeStory, seeView, shelves } from '../support/children'
import { tellsAStory, updateChild, withAChild } from '../support/children'
import { PASSWORD, relativeIn } from '../support/circles'
import { asks } from '../support/conversations'
import { asPrinted } from '../support/housekeeping'
import { talksToHelper } from '../support/helper'
import { allowAi, catchUp, readLetterIn, speaks, startDraft } from '../support/letter-drafts'
import { letterWorld, sendLetter, twoWriters } from '../support/letters'
import { must } from '../support/people'
import { createPost } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
afterEach(() => vi.restoreAllMocks())

const CHILD = { name: 'Chinnamani', ageBand: '10-12', iAmTheirGuardian: true }

/** Everything that any AI is given from now on, also the one that checks what is shared. */
function hearsAll({ ai, safety }: World): unknown[] {
  const given: unknown[] = []
  const ports: unknown[] = Object.values(ai)
  for (const port of [...ports, safety].filter((one) => typeof one === 'object' && one !== null)) {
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

it('not even when something is posted, spoken, sent or asked for them', async () => {
  const world = await letterWorld()
  const { arjun, meera, circle } = await twoWriters(world)
  for (const { call } of [arjun, meera]) await allowAi(call)
  const [given, log] = [hearsAll(world), readsTheLog()]
  const child = must(await createChild(arjun.call, circle, CHILD))
  const [forChildId, circleIds] = [child.id, [circle.id]]
  const { id: draftId } = must(await startDraft(arjun.call, [await speaks(world, arjun.call)]))
  await catchUp(world, 5)
  must(await createPost(arjun.call, { text: 'She sang', circleIds, draftId, forChildId }))
  const letter = { to: { personId: meera.id }, text: 'She says hello', forChildId }
  const { id } = must(await sendLetter(arjun.call, circle, letter))
  must(await readLetterIn(meera.call, id, 'ta-IN'))
  await asks(arjun, circle, meera, 'Why is the sea salty?', forChildId)
  await catchUp(world, 5)
  await (await talksToHelper(world, meera.call)).trySaying('What is new?')
  await world.settle()
  expectNobodyNamed(given)
  expectNobodyNamed(world.email.sent)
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
