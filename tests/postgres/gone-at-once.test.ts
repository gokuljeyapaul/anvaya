import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newPerson, removeMember, setRole } from '../support/circles'
import { must } from '../support/people'
import { TALES } from '../support/readings'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'
import { aFamily, CORE_WRITES, WRITES } from './support/writes'
import type { Family, People } from './support/writes'

const database = realDatabase()
const MOST_STEPS = 90
let outside: Outside
let server: Server
let port: ReturnType<typeof stoppable>
let people: People

beforeAll(async () => {
  port = stoppable(database().port)
  outside = createOutside({ port })
  // Everybody here is in one circle after another, for each place to stop at.
  server = outside.startServer({ tales: TALES, circlesPerPersonMax: 10_000 })
  people = {
    arjun: await newPerson(server, 'Arjun'),
    ravi: await newPerson(server, 'Ravi'),
    meera: await newPerson(server, 'Meera'),
    diya: await newPerson(server, 'Diya'),
  }
  // Their names are still being looked at, and the tables are emptied next.
  await outside.settle()
})
beforeEach(() => database().pool.query('truncate circle, post, memory, letter cascade'))
afterEach(async () => {
  await outside.settle()
  expect(outside.problems.splice(0).map(String)).toEqual([])
})

const inShort = (sql: string | null) => (sql ?? '').replaceAll(/\s+/g, ' ').trim().slice(0, 90)

/** All that a circle holds. Not what a worker makes of it later. */
const TABLES = `circle circle_member call_name member_confirmation invitation thread link turn kept_word word_keeper
  show_choice post post_circle memory memory_circle memory_thing letter letter_delivery voice_circle reading child seen`.split(
  /\s+/,
)
/** What he shared before he was out may still be found fine. Then its place moves, and a name that he gave is read. */
const AS_SHARED = `(to_jsonb(t) - array['created_at', 'shared_at', 'sent_at', 'lands_at', 'told_at', 'wanted_name']
  || jsonb_build_object('name', coalesce(to_jsonb(t) ->> 'wanted_name', to_jsonb(t) ->> 'name')))::text`
async function everythingThere(): Promise<Record<string, string>> {
  const all = TABLES.map(
    (table) =>
      `select '${table}' as name, coalesce(string_agg(${AS_SHARED}, ' ' order by ${AS_SHARED}), '') as rows from ${table} t`,
  )
  const { rows } = await database().pool.query<{ name: string; rows: string }>(all.join(' union all '))
  return Object.fromEntries(rows.map(({ name, rows }) => [name, rows]))
}

/**
 * SPEC 8.5. Stops a request after each of its questions to the database, and lets Arjun take Ravi out meanwhile. Either
 * Arjun has to wait for it, or he is told that Ravi is out, and then nothing of Ravi's may still arrive.
 */
async function arrivesLate(
  write: (family: Family) => Promise<unknown>,
  takesOut: (family: Family) => Promise<unknown>,
) {
  const late: string[] = []
  for (let after = 1; after < MOST_STEPS; after += 1) {
    const family = await aFamily(database().pool, people)
    const { at, goOn, ends } = await port.stop(() => write(family), { after, onlyHolding: false })
    const out = at === null ? null : takesOut(family)
    try {
      const isOut = out !== null && (await endsAlone(database(), out))
      const before = isOut ? await everythingThere() : null
      goOn()
      await Promise.all([ends, out])
      const now = before && (await everythingThere())
      const more = TABLES.filter((table) => before?.[table] !== now?.[table])
      if (more.length > 0) late.push(`${more.join(', ')} after: ${inShort(at)}`)
    } finally {
      goOn()
      await Promise.allSettled([ends, out])
      await outside.settle()
    }
    if (at === null) return late
  }
  throw new Error('It never ends')
}

describe('whoever is out has written their last', () => {
  it.each(Object.entries({ ...WRITES, ...CORE_WRITES }))('%s, while Ravi is taken out', async (_name, write) => {
    // First by itself, or a refusal would prove nothing.
    must(await write(await aFamily(database().pool, people), { ...server, ...outside }))
    const takesOut = async ({ arjun, ravi, circle }: Family) => must(await removeMember(arjun.call, circle, ravi.id))
    expect(await arrivesLate((family) => write(family, { ...server, ...outside }), takesOut)).toEqual([])
  })

  it.each(Object.entries(CORE_WRITES))('%s, while Ravi stops running the circle', async (_name, write) => {
    const takesOut = async ({ arjun, ravi, circle }: Family) =>
      must(await setRole(arjun.call, circle, ravi.id, 'member'))
    expect(await arrivesLate((family) => write(family, { ...server, ...outside }), takesOut)).toEqual([])
  })

  /** SPEC 2.1. */
  it('an answer, while Ravi cancels the link', async () => {
    const answer = CORE_WRITES.answerByLink
    const cancels = async ({ ravi, sentId }: Family) => must(await ravi.call('cancelLink', { threadId: sentId }))
    expect(await arrivesLate((family) => answer(family, { ...server, ...outside }), cancels)).toEqual([])
  })
})
