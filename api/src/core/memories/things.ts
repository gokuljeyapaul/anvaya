import type { MediaId, MemoryId, PersonId, Put } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { hasLanded, maySeeLetter } from '../../access/seeing-letters'
import { maySeePost } from '../../access/seeing-posts'
import type { DatabasePort } from '../../integrations/ports'
import type { MediaDoor } from '../media'

export type MediaNeeds = Pick<MediaDoor, 'hold' | 'areFree' | 'drop' | 'emptyTrash'>

const idsOf = <Kind extends Put['kind']>(things: Put[], kind: Kind) =>
  things.flatMap((thing) => (thing.kind === kind ? [thing.id as Extract<Put, { kind: Kind }>['id']] : []))

/**
 * Whether their owner may put all of these, files apart, in a memory. Until the transaction ends, none of them can be
 * deleted. They are held in the order in which a closing account lets go of them, so the two can't wait for each other.
 */
export async function mayPut(tx: DatabasePort, owner: PersonId, things: Put[], now: Date): Promise<boolean> {
  const [turns, posts, letters] = [idsOf(things, 'turn'), idsOf(things, 'post'), idsOf(things, 'letter')]
  await tx.query('select 1 from turn where id = any($1::uuid[]) order by id for key share', [turns])
  await tx.query('select 1 from post where id = any($1::uuid[]) order by id for key share', [posts])
  await tx.query('select 1 from letter where id = any($1::uuid[]) order by id for key share', [letters])
  // A letter that nobody has yet can still be taken back, so its sender has to wait too.
  const found = await tx.query(
    `select turn.id from turn join thread on thread.id = turn.thread_id
      where turn.id = any($2::uuid[]) and ${mayHear('$1')}
     union all
     select post.id from post where post.id = any($3::uuid[]) and ${maySeePost('$1')}
     union all
     select letter.id from letter where letter.id = any($4::uuid[]) and ${maySeeLetter('$1', '$5')}
        and exists (select 1 from letter_delivery where letter_id = letter.id and ${hasLanded('letter_delivery', '$5')})`,
    [owner, turns, posts, letters, now.toISOString()],
  )
  return found.length === turns.length + posts.length + letters.length
}

/**
 * Whether these are its owner's own files, and in no other place. Gives back those that would be left out, or null.
 * The files are held before the rows that name them, as when somebody deletes a file.
 */
export async function filesLeftOut(
  tx: DatabasePort,
  media: MediaNeeds,
  { owner, memoryId, things }: { owner: PersonId; memoryId: MemoryId | null; things: Put[] },
): Promise<MediaId[] | null> {
  const wanted = idsOf(things, 'media')
  await media.hold(tx, [...wanted, ...(await filesOf(tx, memoryId))])
  // Asked again, because one may have been deleted before we held it.
  const before = await filesOf(tx, memoryId)
  const added = wanted.filter((id) => !before.includes(id))
  if (new Set(wanted).size !== wanted.length || !(await media.areFree(tx, owner, added))) return null
  return before.filter((id) => !wanted.includes(id))
}

export async function filesOf(tx: DatabasePort, memoryId: MemoryId | null): Promise<MediaId[]> {
  const files = await tx.query<{ id: MediaId }>(
    'select media_id as id from memory_thing where memory_id = $1 and media_id is not null order by media_id',
    [memoryId],
  )
  return files.map(({ id }) => id)
}

/** Instead of whatever was in it. */
export async function putIn(tx: DatabasePort, memoryId: MemoryId, things: Put[]): Promise<void> {
  await tx.query('delete from memory_thing where memory_id = $1', [memoryId])
  await tx.query(
    `insert into memory_thing (memory_id, place, post_id, turn_id, letter_id, media_id)
     select $1, place - 1, case when kind = 'post' then id end, case when kind = 'turn' then id end,
            case when kind = 'letter' then id end, case when kind = 'media' then id end
       from unnest($2::text[], $3::uuid[]) with ordinality as chosen (kind, id, place)`,
    [memoryId, things.map(({ kind }) => kind), things.map(({ id }) => id)],
  )
}
