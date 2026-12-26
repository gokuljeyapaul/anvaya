import { DecisionReason } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { must } from '../support/people'
import { allTheyFind, dispute, heldPost, onlyCase, postOf, safeFamily, seeRecords, twoAdmins } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { seePost } from '../support/timelines'

/** A reason from a short list, for what is written down and nothing else. */
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
let caseId: string
let postId: string
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
  postId = await heldPost(family)
  must(await dispute(family.arjun.call, postOf(postId)))
  caseId = (await onlyCase(admins.first.call)).id
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const asks = (name: 'decideCase' | 'shutDown', input: object) => admins.first.call(name, input as never)
const lines = async () => must(await seeRecords(admins.second.call)).items

it('is written down with a decision and a closure, for both admins and never for the family', async () => {
  const { version } = await onlyCase(admins.first.call)
  must(await asks('decideCase', { caseId, version, decision: 'closed', reason: 'without_a_yes' }))
  must(await asks('shutDown', { caseId, of: 'account', for: 'now', reason: 'does_harm' }))
  expect(await lines()).toMatchObject([
    { did: 'shut', of: 'account', reason: 'does_harm' },
    { did: 'kept_closed', reason: 'without_a_yes' },
    { did: 'came_in', reason: null },
    { did: 'came_in', reason: null },
  ])
  const theirs = JSON.stringify(await allTheyFind(family.appa.call, family.circle))
  for (const reason of DecisionReason.options) expect(theirs).not.toContain(reason)
})

it('isn’t told to whoever asked for the look', async () => {
  const { version } = await onlyCase(admins.first.call)
  must(await asks('decideCase', { caseId, version, decision: 'closed', reason: 'without_a_yes' }))
  const seen = JSON.stringify(must(await seePost(family.arjun.call, postId)))
  expect(seen).toContain('"answered":"once"')
  expect(seen).not.toContain('without_a_yes')
})

it('may be left out, and is never a sentence', async () => {
  const { version } = await onlyCase(admins.first.call)
  const decided = { caseId, version, decision: 'closed' }
  expect(await asks('decideCase', { ...decided, reason: 'Arjun is my cousin' })).toMatchObject({
    error: 'invalid_request',
  })
  must(await asks('decideCase', decided))
  expect((await lines())[0]).toMatchObject({ did: 'kept_closed', reason: null })
})
