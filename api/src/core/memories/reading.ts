import type { Media, Memory, MemoryCard, MemoryId, PersonId, Put, Thing } from '@anvaya/shared'
import { maySeeMemory, maySeeThing, waitsForThem } from '../../access/seeing-memories'
import { sharedCheck } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import { leaveOutCheck } from '../for-child'
import type { Unchecked } from '../for-child'
import { readLetters } from '../letters'
import { MEDIA } from '../media'
import { happened, readPosts } from '../posts'
import { named } from '../named'
import { waitsOf } from '../sharing'
import { isoTime } from '../time'

export const CHANGED_AT = isoTime('memory.changed_at')

type Card = MemoryCard & Pick<Memory, 'changedAt'>

/** Memories as one person may see them, in no particular order and without what is in them. Any they may not see are left out. */
export async function readMemories(db: DatabasePort, viewer: PersonId, memoryIds: string[]): Promise<Card[]> {
  const memories = await db.query<Unchecked<Card>>(
    `select memory.id, ${named('owner')} as owner, memory.title, memory.text,
            ${sharedCheck('memory', '$1')} as check, ${happened('memory')} as happened,
            case when memory.owner_id = $1 then ${isoTime('memory.created_at')} end as "createdAt",
            ${waitsOf('memory', 'memory.owner_id = $1')} as waits,
            case when memory.owner_id = $1 then ${CHANGED_AT} end as "changedAt",
            case when memory.owner_id = $1 then
              (select coalesce(json_agg(circle_id order by shared_at, circle_id), '[]')
                 from memory_circle where memory_id = memory.id) end as circles
       from memory join person owner on owner.id = memory.owner_id
      where memory.id = any($2::uuid[]) and ${maySeeMemory('$1')}`,
    [viewer, memoryIds],
  )
  return memories.map(leaveOutCheck)
}

/** One of them, with everything in it that this person may see. */
export async function readMemory(
  db: DatabasePort,
  viewer: PersonId,
  memoryId: MemoryId,
  now: Date,
): Promise<Memory | null> {
  const [memories, found] = await Promise.all([
    readMemories(db, viewer, [memoryId]),
    findThings(db, viewer, memoryId, now),
  ])
  const [memory] = memories
  if (!memory) return null
  const things = await openThings(
    db,
    viewer,
    found.filter(({ isShown }) => isShown),
    now,
  )
  return { ...memory, things, someForOthers: found.some(({ isShown, isWaiting }) => !isShown && !isWaiting) }
}

interface Found {
  kind: Put['kind']
  id: string
  turn: Thing['turn']
  media: Media | null
  /** Whether the person looking may see it. Never tell them about one they may not. */
  isShown: boolean
  /** Hidden from them until somebody says who they are. Then not even `someForOthers` may give it away. */
  isWaiting: boolean
}

/** In their order. One that its owner can't open any more is there for nobody. */
function findThings(db: DatabasePort, viewer: PersonId, memoryId: MemoryId, now: Date): Promise<Found[]> {
  return db.query<Found>(
    `select case when post_id is not null then 'post' when turn_id is not null then 'turn'
                 when letter_id is not null then 'letter' else 'media' end as kind,
            coalesce(post_id, turn_id, letter_id, media_id) as id,
            case when turn_id is not null then json_build_object('threadId', thread.id, 'turnId', turn_id) end as turn,
            (select to_json(file) from (select ${MEDIA} from media where media.id = memory_thing.media_id) file) as media,
            ${maySeeThing('$2', '$3')} as "isShown", ${waitsForThem('$2')} as "isWaiting"
       from memory join memory_thing on memory_thing.memory_id = memory.id
       left join post on post.id = memory_thing.post_id
       left join turn on turn.id = memory_thing.turn_id
       left join thread on thread.id = turn.thread_id
       left join letter on letter.id = memory_thing.letter_id
      where memory.id = $1 and ${maySeeMemory('$2')} and ${maySeeThing('memory.owner_id', '$3')}
      order by memory_thing.place`,
    [memoryId, viewer, now.toISOString()],
  )
}

/** Just as each looks when it is opened by itself. */
async function openThings(db: DatabasePort, viewer: PersonId, found: Found[], now: Date): Promise<Thing[]> {
  const idsOf = (kind: Put['kind']) => found.filter((one) => one.kind === kind).map(({ id }) => id)
  const [posts, letters] = await Promise.all([
    readPosts(db, viewer, idsOf('post')).then(byId),
    readLetters(db, viewer, idsOf('letter'), now).then(byId),
  ])
  return found.flatMap(({ kind, id, turn, media }) => {
    const thing = { kind, id, turn, media, post: posts.get(id) ?? null, letter: letters.get(id) ?? null }
    // Deleted, or no longer shared, while we were looking.
    return thing[kind] === null ? [] : [thing]
  })
}

const byId = <One extends { id: string }>(all: One[]) => new Map<string, One>(all.map((one) => [one.id, one]))
