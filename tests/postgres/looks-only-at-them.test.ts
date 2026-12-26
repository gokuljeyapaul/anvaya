import { beforeAll, expect, it } from 'vitest'
import { KINDS } from '../../api/src/access/sight-kinds'
import type { Kind } from '../../api/src/access/sight-kinds'
import { sightOf, whoSees } from '../../api/src/access/sight-looking'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { createChildCircles } from '../../api/src/core/children/circles'
import { forgetChildren } from '../../api/src/core/children/forgetting'
import { createParents } from '../../api/src/core/children/parents'
import { realDatabase } from './support/database'

/** SPEC 27.11. Every change looks who can see a thing, before and after. So that may not take longer with every stranger who joins. A newer Postgres finds its way by itself. This one doesn't. */
const database = realDatabase()
beforeAll(async () => {
  await database().pool.query(
    `insert into person (name, language) select 'Somebody', 'ta-IN' from generate_series(1, 3000)`,
  )
  await database().pool.query(
    `with home as (insert into circle (name) select 'Home' from generate_series(1, 1000) returning id),
          numbered as (select id, row_number() over () as place from home)
     insert into circle_member (circle_id, person_id, role)
     select numbered.id, somebody.id, 'member' from numbered
       join (select id, row_number() over () as place from person) somebody on somebody.place % 1000 + 1 = numbered.place`,
  )
  await database().pool.query('analyze')
}, 60_000)

interface Node {
  'Node Type': string
  Alias?: string
  'Index Cond'?: string
  'Recheck Cond'?: string
  Plans?: Node[]
}
const nodesOf = (node: Node): Node[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)]

/** By what the database would look up the rows of `alias`. Without that, it goes through all of them. */
async function findsThem(look: (db: DatabasePort) => Promise<unknown>, alias = 'watcher'): Promise<string[]> {
  const found: string[] = []
  await look({
    async query(sql, params) {
      const { rows } = await database().pool.query<{ 'QUERY PLAN': { Plan: Node }[] }>(`explain (format json) ${sql}`, [
        ...(params ?? []),
      ])
      const nodes = rows.flatMap((row) => row['QUERY PLAN'].flatMap(({ Plan }) => nodesOf(Plan)))
      found.push(
        ...nodes
          .filter(({ Alias }) => Alias?.replace(/_\d+$/, '') === alias)
          .map((node) => node['Index Cond'] ?? node['Recheck Cond'] ?? `all, by ${node['Node Type']}`),
      )
      return []
    },
    transaction: () => Promise.reject(new Error('Looking needs no transaction')),
  })
  return found
}

it.each(Object.keys(KINDS) as Kind[])(
  'who can see a %s is found without looking at everybody there is',
  async (kind) => {
    const thing = { kind, id: crypto.randomUUID() }
    for (const look of [sightOf, whoSees]) {
      const found = await findsThem((db) => look(db, [thing]))
      expect(found.length, look.name).toBeGreaterThan(0)
      for (const way of found) expect(way, look.name).toMatch(/^\(id = /)
    }
  },
)

/** SPEC 30.12, which looks at the same moment who has the nickname of a child in a list. */
const [person, child, circle] = [0, 1, 2].map(() => crypto.randomUUID()) as [never, never, never]
const now = () => new Date()
const LISTS: Record<string, [alias: string, look: (db: DatabasePort) => Promise<unknown>]> = {
  'the children in a circle': ['person', (db) => createChildCircles(db, now).childrenIn(person, circle)],
  'the circles of a child': ['person', (db) => createChildCircles(db, now).of(person, child)],
  'the parents of a child': ['person', (db) => createParents(db, now).of(person, child)],
  'who has the nickname of a child': ['member', (db) => forgetChildren(db, [{ id: child }])],
}
it.each(Object.entries(LISTS))('%s: without looking at everybody there is', async (_, [alias, look]) => {
  const found = await findsThem(look, alias)
  expect(found.length).toBeGreaterThan(0)
  for (const way of found) expect(way).not.toMatch(/^all/)
})
