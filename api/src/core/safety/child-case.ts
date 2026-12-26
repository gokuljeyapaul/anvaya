import type { DatabasePort } from '../../integrations/ports'
import { ownWords } from './things'
import type { Thing } from './things'

/** As SQL: a file that nobody may delete, whatever becomes of the rest. */
export const isKeptForThePolice = (path: string) =>
  `exists (select 1 from child_case where ${path} = any(child_case.paths))`

/** As SQL: a file of something that was deleted before anybody had looked at it. It waits for that. */
export const waitsForALook = (path: string) =>
  `exists (select 1 from safety_left where ${path} = any(safety_left.paths))`

/** Anything sexual that may involve a child. The thing must be held, so that its files are still there. */
export async function keepForThePolice(
  tx: DatabasePort,
  { kind, id, author, words, besides = [], files }: Thing,
  authorName: string | null = null,
): Promise<void> {
  const paths = files.map(({ path }) => path)
  await tx.query(
    `insert into child_case (kind, thing_id, author_id, author_name, words, paths, besides)
     select $1, $2, $3, coalesce($6, (select coalesce(wanted_name, name) from person where id = $3)), $4, $5::text[], $7
      where not exists (select 1 from child_case where thing_id = $2 and words is not distinct from $4 and paths = $5::text[])`,
    [
      kind,
      id,
      author,
      ownWords({ words, besides }).join('\n\n') || null,
      paths,
      authorName,
      besides.join('\n\n') || null,
    ],
  )
  await tx.query('delete from file_to_delete where path = any($1::text[])', [paths])
}
