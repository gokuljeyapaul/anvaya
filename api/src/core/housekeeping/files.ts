import type { DatabasePort, FilesPort, StoredFile } from '../../integrations/ports'
import { isKeptForThePolice, waitsForALook } from '../safety/child-case'
import { READING_PLACE } from '../../access/seeing-readings'
import { IS_A_NEW_SOUND, IS_A_PIECE } from '../../jobs'

const PAGE = 1000

export type Listing = ReadonlyMap<string, StoredFile>

/** What the storage says of itself, such as which database it belongs to. No family's file. */
const ABOUT = 'about/'

/**
 * Every file of a family, by the path that records call it by, also when it has moved. What was left behind is just
 * being removed, so nobody counts it. A copy that nothing points to keeps its own name, and is lost.
 */
export async function listFiles(db: DatabasePort, files: Pick<FilesPort, 'list'>): Promise<Listing> {
  const all = new Map([...(await everyFile(files))].filter(([path]) => !path.startsWith(ABOUT)))
  const moved = await db.query<{ path: string; place: string; leftBehind: string[] }>(
    'select path, place, left_behind as "leftBehind" from file_place where place <> path',
  )
  for (const { path, place, leftBehind } of moved) {
    const file = all.get(place)
    for (const gone of [place, ...leftBehind]) all.delete(gone)
    if (file) all.set(path, { ...file, path })
  }
  return all
}

/** As the storage has them. */
export async function everyFile(files: Pick<FilesPort, 'list'>): Promise<Listing> {
  const all = new Map<string, StoredFile>()
  const read = (after?: string) => files.list({ limit: PAGE, ...(after === undefined ? {} : { after }) })
  for (let page = await read(); page.length > 0; page = await read(page.at(-1)?.path)) {
    for (const file of page) all.set(file.path, file)
  }
  return all
}

/**
 * Of these files, the ones no record points to. Only true when asked after they were listed: a file's record is saved
 * before the file is, but for one read aloud. Its job is there until it is saved, or its place belongs to the reading.
 */
export async function unknownOf(db: DatabasePort, paths: string[]): Promise<Set<string>> {
  const unknown = await db.query<{ path: string }>(
    `select listed.path from unnest($1::text[]) as listed (path)
      where not exists (select 1 from media where listed.path in (media.path, media.upload_path))
        and not exists (select 1 from turn where turn.audio_path = listed.path)
        and not exists (select 1 from job where ${IS_A_NEW_SOUND('listed.path')})
        and not exists (select 1 from derived where kind = 'read_aloud' and content->>'path' = listed.path)
        and not exists (select 1 from reading where ${READING_PLACE} = listed.path)
        and not exists (select 1 from reading_job where ${IS_A_PIECE('listed.path')})
        and not ${isKeptForThePolice('listed.path')}
        and not ${waitsForALook('listed.path')}
        and not exists (select 1 from file_to_delete where file_to_delete.path = listed.path)`,
    [paths],
  )
  return new Set(unknown.map(({ path }) => path))
}

/** A few are broken uploads. More can't be explained by that, so then somebody has to look first. */
const USUAL = { few: 3, files: 20, share: 0.1 }

export const isUsual = (lost: number, all: number) =>
  lost <= USUAL.few || (lost <= USUAL.files && lost <= all * USUAL.share)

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
