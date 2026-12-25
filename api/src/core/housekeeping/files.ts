import type { DatabasePort, FilesPort, StoredFile } from '../../integrations/ports'
import { isKeptForThePolice } from '../safety/child-case'
import { IS_A_PIECE, READING_PLACE, SOUND_PLACE } from '../../jobs'

const PAGE = 1000

export type Listing = ReadonlyMap<string, StoredFile>

export async function listFiles(files: Pick<FilesPort, 'list'>): Promise<Listing> {
  const all = new Map<string, StoredFile>()
  const read = (after?: string) => files.list({ limit: PAGE, ...(after === undefined ? {} : { after }) })
  for (let page = await read(); page.length > 0; page = await read(page.at(-1)?.path)) {
    for (const file of page) all.set(file.path, file)
  }
  return all
}

/**
 * Of these files, the ones no record points to. Only true when asked after they were listed: a file's record is saved
 * before the file is, but for one read aloud. Its place belongs to the turn or the reading from the start.
 */
export async function unknownOf(db: DatabasePort, paths: string[]): Promise<Set<string>> {
  const unknown = await db.query<{ path: string }>(
    `select listed.path from unnest($1::text[]) as listed (path)
      where not exists (select 1 from media where listed.path in (media.path, media.upload_path))
        and not exists (select 1 from turn where turn.audio_path = listed.path)
        and not exists (select 1 from turn where ${SOUND_PLACE} = listed.path)
        and not exists (select 1 from derived where kind = 'read_aloud' and content->>'path' = listed.path)
        and not exists (select 1 from reading where ${READING_PLACE} = listed.path)
        and not exists (select 1 from reading_job where ${IS_A_PIECE('listed.path')})
        and not ${isKeptForThePolice('listed.path')}
        and not exists (select 1 from file_to_delete where file_to_delete.path = listed.path)`,
    [paths],
  )
  return new Set(unknown.map(({ path }) => path))
}

/** Fewer than this could really all be lost. */
const A_FEW = 10

class DatabaseKnowsNoFile extends Error {
  override readonly name = 'DatabaseKnowsNoFile'
}

/**
 * With an empty or a wrong database beside the right storage, every file a family has would look lost. So when it knows
 * none of them at all, nothing is removed, and somebody has to look.
 */
export async function checkTheyBelongTogether(db: DatabasePort, listing: Listing, batch: number): Promise<void> {
  if (listing.size < A_FEW) return
  const paths = [...listing.keys()]
  for (let i = 0; i < paths.length; i += batch) {
    const some = paths.slice(i, i + batch)
    if ((await unknownOf(db, some)).size < some.length) return
  }
  throw new DatabaseKnowsNoFile()
}

/** Every file that should be there now. Not one still on its way, or that was refused or deleted. */
const EXPECTED = `
  select path from media where status = 'ready' and deleted_at is null
  union
  select audio_path from turn
   where audio_path is not null and not exists (select 1 from media where media.path = turn.audio_path)
  union
  select content->>'path' from derived where kind = 'read_aloud'
  union
  select ${READING_PLACE} from reading where made_at is not null`

/** How many records have lost their file. Each is looked at twice, because families go on while this runs. */
export async function countMissing(db: DatabasePort, files: Pick<FilesPort, 'exists'>, listing: Listing) {
  const expected = await db.query<{ path: string }>(EXPECTED)
  const missing: string[] = []
  for (const { path } of expected) if (!listing.has(path) && !(await files.exists(path))) missing.push(path)
  if (missing.length === 0) return 0
  const still = await db.query(`select 1 from (${EXPECTED}) expected where path = any($1)`, [missing])
  return still.length
}
