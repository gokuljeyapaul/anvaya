import { beforeAll, expect, it } from 'vitest'
import { KINDS } from '../../api/src/access/sight-kinds'
import type { Kind } from '../../api/src/access/sight-kinds'
import { sightOf, whoSees } from '../../api/src/access/sight-looking'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { realDatabase } from './support/database'

/** SPEC 27.11. Every change looks who can see a thing, before and after. So that may not take longer with every stranger who joins. A newer Postgres finds its way by itself. This one doesn't. */
const database = realDatabase()
beforeAll(async () => {
  await database().pool.query(
    `insert into person (name, language) select 'Somebody', 'ta-IN' from generate_series(1, 3000)`,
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

/** By what the database would look up the people who may see it. Without that, it goes through all of them. */
async function findsThem(look: (db: DatabasePort) => Promise<unknown>): Promise<string[]> {
  const found: string[] = []
  await look({
    async query(sql, params) {
      const { rows } = await database().pool.query<{ 'QUERY PLAN': { Plan: Node }[] }>(`explain (format json) ${sql}`, [
        ...(params ?? []),
      ])
      const nodes = rows.flatMap((row) => row['QUERY PLAN'].flatMap(({ Plan }) => nodesOf(Plan)))
      found.push(
        ...nodes
          .filter(({ Alias }) => Alias === 'watcher')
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
