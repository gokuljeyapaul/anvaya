import type { PersonId } from '@anvaya/shared'
import { createCan } from '../../access/can'
import type { CopiesPort, DatabasePort, FilesPort, SafetyPort, TemporaryLink } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import { waitsForALook } from '../safety/child-case'

const ACTIONS = { media: 'see_media', turn: 'hear', reading: 'see_reading' } as const
/** What the file belongs to, for whoever wants to open it. */
export type Opens = { [Kind in keyof typeof ACTIONS]: { kind: Kind; id: string } }[keyof typeof ACTIONS]

/**
 * A link to a file for one person, who may open it. Null when they lost the right to it while they were asking. Inside
 * a transaction it is asked for there.
 */
export type PlayLink = (db: DatabasePort, person: PersonId, path: string, of: Opens) => Promise<TemporaryLink | null>

interface Place {
  path: string
  place: string
  wantedAt: string | null
  leftBehind: string[]
}
const PLACE = `path, place, move_wanted_at::text as "wantedAt", left_behind as "leftBehind"`
const OURS = 'about/'
const MOST_AT_ONCE = 20
/** A little longer than a link works, so none is forgotten while it does. */
const HELD_FOR = `interval '6 minutes'`
/** Longer than anybody's request goes on after it was allowed. */
const JUST_NOW = `interval '1 minute'`

export interface LinksNeeds {
  db: DatabasePort
  files: FilesPort
  report: (error: unknown) => void
  now: () => Date
}

/**
 * Who holds a link to a file, and where the file lies. Storage can't end a link, so when somebody may no longer open a
 * file they hold a link to, the file moves. Everybody else goes on calling it by its first path: only `files` here
 * knows the place. Owns: file_link, file_place.
 */
export function createLinks({ db, files, report, now }: LinksNeeds) {
  /** What we keep there for ourselves never moves. It is also read inside a transaction, which would wait for this. */
  async function placesOf(paths: readonly string[]): Promise<Place[]> {
    const theirs = paths.filter((path) => !path.startsWith(OURS))
    if (theirs.length === 0) return []
    return db.query<Place>(`select ${PLACE} from file_place where path = any($1::text[])`, [theirs])
  }

  async function placeOf(path: string): Promise<string> {
    return (await placesOf([path]))[0]?.place ?? path
  }

  /** Wherever they are, and whatever was left behind. */
  async function remove(paths: string[]): Promise<void> {
    const places = await placesOf(paths)
    await files.remove([...new Set([...paths, ...places.flatMap(({ place, leftBehind }) => [place, ...leftBehind])])])
    for (const { path, place } of places) {
      const gone = await db.query('delete from file_place where path = $1 and place = $2 returning 1', [path, place])
      if (gone.length === 0) throw new PlainError('A file was moved while it was being removed')
    }
  }

  /** The new place is saved before the old one goes. So whatever breaks off, the file is there, and this goes on. */
  async function moveOne({ path, place, wantedAt, leftBehind }: Place): Promise<void> {
    let behind = leftBehind
    if (wantedAt !== null && (await files.exists(place))) {
      const next = `${path}/moved/${crypto.randomUUID()}`
      await files.copy(place, next)
      const moved = await db.query(
        `with ended as (delete from file_link where path = $1)
         update file_place set place = $3, left_behind = left_behind || $2::text,
                move_wanted_at = nullif(move_wanted_at, $4::timestamptz)
          where path = $1 and place = $2 returning 1`,
        [path, place, next, wantedAt],
      )
      if (moved.length === 0) {
        await files.remove([next])
        return
      }
      behind = [...behind, place]
    }
    await files.remove(behind)
    await db.query(
      `update file_place set move_wanted_at = nullif(move_wanted_at, $3::timestamptz),
              left_behind = array(select unnest(left_behind) except select unnest($2::text[])) where path = $1`,
      [path, behind, wantedAt],
    )
  }

  /** Those that somebody still holds a link to and may not open. What is being deleted goes anyway. Never throws. */
  async function move(): Promise<void> {
    try {
      const due = await db.query<Place>(
        `select ${PLACE} from file_place
          where (move_wanted_at is not null or left_behind <> '{}') and (${waitsForALook('file_place.path')}
             or not exists (select 1 from file_to_delete where file_to_delete.path = file_place.path))
          order by move_wanted_at limit $1`,
        [MOST_AT_ONCE],
      )
      const failed: unknown[] = []
      for (const one of due) await moveOne(one).catch((error: unknown) => failed.push(error))
      // The original errors may name the files, and so their owners.
      if (failed.length > 0) throw failed[0]
      if (due.length === MOST_AT_ONCE) await move()
    } catch (error) {
      report(new PlainError(`Links to files could not be ended yet: ${kindOf(error)}`))
    }
  }

  const known: FilesPort = {
    ...files,
    playLink: async (path) => files.playLink(await placeOf(path)),
    exists: async (path) => files.exists(await placeOf(path)),
    size: async (path) => files.size(await placeOf(path)),
    read: async (path, part) => files.read(await placeOf(path), part),
    remove,
  }

  return {
    files: known,

    /** For whatever reads a file on its own. */
    copiesOf: (copies: CopiesPort): CopiesPort => ({
      smaller: async (path) => copies.smaller(await placeOf(path)),
      stills: async (path, longest) => copies.stills(await placeOf(path), longest),
    }),
    listening: (safety: SafetyPort): SafetyPort => ({
      prices: safety.prices,
      look: (part) => safety.look(part),
      listen: async (sound, how) => safety.listen({ ...sound, path: await placeOf(sound.path) }, how),
    }),

    /** Noted before it is given, so whatever ends it finds it. */
    playLink: (async (on, person, path, of) => {
      const [found] = await on.query<{ place: string; hasLost: boolean }>(
        `with held as (
           insert into file_link (path, person_id, until) values ($1, $2, now() + ${HELD_FOR})
           on conflict (path, person_id) do update set until = excluded.until)
         select coalesce((select place from file_place where path = $1), $1) as place,
                exists (select 1 from change where person_id = $2 and what <> 'new' and created_at > now() - ${JUST_NOW})
                  as "hasLost"`,
        [path, person],
      )
      if (!found) return null
      if (found.hasLost && !(await createCan(on, now)({ kind: 'member', personId: person }, ACTIONS[of.kind], of)))
        return null
      return files.playLink(found.place)
    }) satisfies PlayLink,
    move,
  }
}

export type Links = ReturnType<typeof createLinks>
