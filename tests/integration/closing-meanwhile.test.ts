import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import type { Call, Result } from '../../web/src/api/client'
import { membersOf, newPerson, PASSWORD, seeProfile, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { createTestDatabase } from '../support/database'
import { accepts } from '../support/invitations'
import { invitationToken, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const REFUSED = ['sign_in_required', 'link_unusable']
const GONE = { ok: false, error: 'sign_in_required' }
const MOST_STEPS = 15

/** Something that happens just before the backend's next steps: a query on its own, or a whole transaction. */
let meanwhile: () => Promise<void> = () => Promise.resolve()
let world: World
let arjun: Someone

beforeEach(async () => {
  const db = await createTestDatabase()
  world = await createWorld({ db, database: interrupted(db) })
  arjun = await newPerson(world, 'Arjun')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

function interrupted(db: PGlite): DatabasePort {
  const inside = (on: Pick<PGlite, 'query'>): DatabasePort => ({
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await on.query<Row>(sql, [...params])).rows,
    transaction: (work) => work(inside(on)),
  })
  return {
    query: async (sql, params) => {
      await meanwhile()
      return inside(db).query(sql, params)
    },
    transaction: async (work) => {
      await meanwhile()
      return db.transaction((tx) => work(inside(tx)))
    },
  }
}

/** Asks, and closes the account from another phone just before one of the steps. Says whether it came that far. */
async function closingBefore(step: number, call: Call, ask: () => Promise<Result<unknown>>) {
  let steps = 0
  let hasClosed = false
  meanwhile = async () => {
    steps += 1
    if (steps !== step) return
    hasClosed = true
    must(await closeAccount(call, { password: PASSWORD }))
  }
  const answer = await ask()
  meanwhile = () => Promise.resolve()
  await world.settle()
  return { answer, hasClosed }
}

it('seeing one’s profile as the account closes asks for a sign-in, whenever it closes', async () => {
  let step = 0
  let hasClosed = true
  while (hasClosed && step < MOST_STEPS) {
    step += 1
    const { call } = await newPerson({ browser: () => world.browser(undefined, `198.51.100.${String(step)}`) }, 'Kavya')
    const seen = await closingBefore(step, call, () => seeProfile(call))
    ;({ hasClosed } = seen)
    if (hasClosed) expect(seen.answer, `before step ${String(step)}`).toEqual(GONE)
  }
  expect(step, 'steps until nothing was left to interrupt').toBeGreaterThan(2)
  expect(step).toBeLessThan(MOST_STEPS)
})

it.each([
  ['by email', 'kavya@example.com'],
  ['by link', undefined],
])(
  'accepting an invitation %s as the account closes is refused, and leaves nobody without a name',
  async (_how, email) => {
    let step = 0
    let hasClosed = true
    while (hasClosed && step < MOST_STEPS) {
      step += 1
      const circle = must(await startAlone(arjun.call, `Circle ${String(step)}`))
      const { call } = await newPerson(
        { browser: () => world.browser(undefined, `198.51.100.${String(step)}`) },
        'Kavya',
      )
      const who = { kind: 'new', name: 'Kavya', callName: 'Kavya', language: 'en-IN' } as const
      const { linkUrl } = must(await arjun.call('invite', { circleId: circle.id, who, ...(email && { email }) }))
      await world.settle()
      const token = linkUrl?.split('#')[1] ?? invitationToken(world)
      const accepted = await closingBefore(step, call, () => accepts(call, token))
      ;({ hasClosed } = accepted)
      // It may also close just after they came in, and then they are out again.
      // An invitation by email goes with the account.
      if (!accepted.answer.ok) expect(REFUSED, `before step ${String(step)}`).toContain(accepted.answer.error)
      if (hasClosed) expect(await membersOf(arjun.call, circle), `before step ${String(step)}`).toHaveLength(1)
    }
    expect(step, 'steps until nothing was left to interrupt').toBeGreaterThan(3)
    expect(step).toBeLessThan(MOST_STEPS)
  },
)
