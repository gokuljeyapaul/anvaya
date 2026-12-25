import { expect, it, vi } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD, relativeIn, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { createTestDatabase } from '../support/database'
import { allowsAi, clip, readyToSend, records, startHelper, talksToHelper, waitingIn } from '../support/helper'
import type { Talk } from '../support/helper'
import { writeTo } from '../support/letters'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })

type Step = () => Promise<unknown>

/** A world in which something else can happen between any two steps the backend takes in its database. */
async function worldWithGaps() {
  const db = await createTestDatabase()
  let left = Infinity
  let then: Step = () => Promise.resolve()
  const gap = async () => {
    if (left > 0) {
      left -= 1
      return
    }
    left = Infinity
    await then()
  }
  const over =
    (at: Pick<typeof db, 'query'>): DatabasePort['query'] =>
    async <Row>(sql: string, params: readonly unknown[] = []) =>
      (await at.query<Row>(sql, [...params])).rows
  const database: DatabasePort = {
    query: async <Row>(sql: string, params?: readonly unknown[]) => {
      await gap()
      return over(db)<Row>(sql, params)
    },
    transaction: async (work) => {
      await gap()
      return db.transaction((tx) => {
        const inside: DatabasePort = { query: over(tx), transaction: (more) => more(inside) }
        return work(inside)
      })
    },
  }
  return {
    world: await createWorld({ db, database }),
    /** False when all was over before that many steps. */
    during: async (steps: number, happens: Step, work: Step): Promise<boolean> => {
      let hasHappened = false
      then = async () => {
        hasHappened = true
        await happens()
      }
      left = steps
      await work()
      left = Infinity
      return hasHappened
    },
  }
}

interface Hers {
  world: World
  call: Call
  talk: Talk
}
type Asks = (hers: Hers) => Promise<() => Promise<{ ok: boolean; error?: string }>>

/** Each gets ready first, and then asks for the one thing that is interrupted. */
const REQUESTS: [string, Asks][] = [
  ['opening the helper', ({ call }) => Promise.resolve(() => startHelper(call))],
  [
    'saying something',
    async ({ world, call, talk }) => {
      const audioId = await clip(world, call)
      world.helper.words.push('Send a message to Arjun')
      return () => talk.tell({ kind: 'said', audioId, pendingId: null })
    },
  ],
  [
    'recording a message',
    async ({ world, call, talk }) => {
      await talk.says('Send a message to Arjun')
      const audioId = await records(world, call)
      return () => talk.tell({ kind: 'recording', audioId })
    },
  ],
  [
    'saying yes aloud',
    async ({ world, call, talk }) => {
      const pendingId = waitingIn(await readyToSend(world, talk))
      const audioId = await clip(world, call)
      world.helper.words.push('Yes')
      return () => talk.tell({ kind: 'said', audioId, pendingId })
    },
  ],
  [
    'tapping yes',
    async ({ world, talk }) => {
      const pendingId = waitingIn(await readyToSend(world, talk))
      return () => talk.tell({ kind: 'tap', pendingId, yes: true })
    },
  ],
]

const LEFT = 'select person_id from helper_conversation union all select person_id from helper_day'

it.each(REQUESTS)(
  'an account that closes in the middle of %s leaves nothing, whenever that is, and is told to sign in',
  async (_what, getReady) => {
    const { world, during } = await worldWithGaps()
    const arjun = await newPerson(world, 'Arjun')
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    const leftBehind: unknown[] = []
    const toldElse: unknown[] = []
    let steps = 0
    for (;;) {
      const name = `Kamala${String(steps)}`
      // Each lives somewhere else, because one home can't open so many accounts in a day.
      const browser = () => world.browser(undefined, `198.51.100.${String(steps + 1)}`)
      const paati = await relativeIn({ ...world, browser }, circle, name)
      const { call } = paati
      await allowsAi(call)
      // He keeps what he wrote to her, so a row without a name stays, and more could hang on it.
      must(await writeTo(arjun.call, circle, paati, 'The mangoes came.'))
      const otherPhone = browser()
      must(await otherPhone('signIn', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD }))
      world.helper.words.length = 0
      const ask = await getReady({ world, call, talk: await talksToHelper(world, call) })
      const closes = async () => must(await closeAccount(otherPhone, { password: PASSWORD }))
      let error: string | undefined
      const isMidway = await during(steps, closes, async () => ({ error } = { error: undefined, ...(await ask()) }))
      await world.settle()
      if (!isMidway) break
      const { rows } = await world.db.query(LEFT)
      if (rows.length > 0) leftBehind.push({ steps, rows })
      if (error !== undefined && error !== 'sign_in_required') toldElse.push({ steps, error })
      steps += 1
    }
    expect(steps, 'how often it was interrupted').toBeGreaterThan(3)
    expect({ leftBehind, toldElse, problems: world.problems }).toEqual({ leftBehind: [], toldElse: [], problems: [] })
  },
)
