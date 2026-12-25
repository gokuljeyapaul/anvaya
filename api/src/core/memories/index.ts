import type { CircleId, Input, Memory, MemoryId, PersonId } from '@anvaya/shared'
import { holdCircles, isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { isStillToCome } from '../posts'
import { readMemory } from './reading'
import { filesLeftOut, filesOf, mayPut, putIn } from './things'
import type { MediaNeeds } from './things'

export { readMemories } from './reading'

export interface MemoriesNeeds {
  db: DatabasePort
  media: MediaNeeds
  now: () => Date
}

type Refused = 'not_found' | 'invalid_request'

/** What people gather under a title, for themselves and their circles. Owns: memory, memory_circle, memory_thing. */
export function createMemories({ db, media, now }: MemoriesNeeds) {
  async function readOwn(tx: DatabasePort, owner: PersonId, memoryId: MemoryId): Promise<Memory> {
    const memory = await readMemory(tx, owner, memoryId, now())
    if (!memory) throw new Error('A memory disappeared while being saved')
    return memory
  }

  return {
    see: (viewer: PersonId, memoryId: MemoryId) => readMemory(db, viewer, memoryId, now()),

    /** Nothing is saved unless all of it can be, as asked. */
    async create(owner: PersonId, input: Input<'createMemory'>): Promise<Memory | 'invalid_request'> {
      const { happened, things, circleIds } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      return db.transaction(async (tx) => {
        await holdEveryCircleOf(tx, owner)
        if (!(await isStillIn(tx, owner, circleIds))) return 'invalid_request'
        await mustStillBeHere(tx, owner)
        if (!(await mayPut(tx, owner, things, now()))) return 'invalid_request'
        if (!(await filesLeftOut(tx, media, { owner, memoryId: null, things }))) return 'invalid_request'

        const [memory] = await tx.query<{ id: MemoryId }>(
          `insert into memory (owner_id, title, text, happened_year, happened_month, happened_day)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [owner, ...inColumns(input)],
        )
        if (!memory) throw new Error('An insert returned no id')
        await putIn(tx, memory.id, things)
        await shareWith(tx, memory.id, circleIds)
        return readOwn(tx, owner, memory.id)
      })
    },

    /** Its words and its things. A file that is left out had no other place, so it is deleted. */
    async change(owner: PersonId, input: Input<'changeMemory'>): Promise<Memory | Refused> {
      const { memoryId, happened, things } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const outcome = await db.transaction(async (tx) => {
        await holdEveryCircleOf(tx, owner)
        // While it is there, so is its owner.
        if (!(await hold(tx, memoryId))) return 'not_found'
        if (!(await mayPut(tx, owner, things, now()))) return 'invalid_request'
        const leftOut = await filesLeftOut(tx, media, { owner, memoryId, things })
        if (!leftOut) return 'invalid_request'

        await tx.query(
          `update memory set title = $2, text = $3, happened_year = $4, happened_month = $5, happened_day = $6
            where id = $1`,
          [memoryId, ...inColumns(input)],
        )
        await putIn(tx, memoryId, things)
        for (const id of leftOut) await media.drop(tx, id)
        return readOwn(tx, owner, memoryId)
      })
      media.emptyTrash()
      return outcome
    },

    /** Its own files go with it. Everything else in it stays where it was. False when it was already deleted. */
    async remove(memoryId: MemoryId): Promise<boolean> {
      const removed = await db.transaction(async (tx) => {
        if (!(await hold(tx, memoryId))) return false
        await media.hold(tx, await filesOf(tx, memoryId))
        const files = await filesOf(tx, memoryId)
        await tx.query('delete from memory where id = $1', [memoryId])
        for (const id of files) await media.drop(tx, id)
        return true
      })
      media.emptyTrash()
      return removed
    },

    /** Sharing it again changes nothing, not even when it arrived. */
    share(owner: PersonId, { memoryId, circleId }: Input<'shareMemory'>): Promise<'shared' | Refused> {
      return db.transaction(async (tx) => {
        if (!(await isStillIn(tx, owner, [circleId]))) return 'invalid_request'
        if (!(await hold(tx, memoryId))) return 'not_found'
        await shareWith(tx, memoryId, [circleId])
        return 'shared'
      })
    },

    /** Also from a circle its owner has left. */
    async unshare({ memoryId, circleId }: Input<'unshareMemory'>): Promise<void> {
      await db.query('delete from memory_circle where memory_id = $1 and circle_id = $2', [memoryId, circleId])
    },
  }
}

/** The title, the text, and the year, month and day it happened. */
function inColumns({ title, text, happened }: Pick<Memory, 'title' | 'text' | 'happened'>) {
  return [title, text, happened?.year ?? null, happened?.month ?? null, happened?.day ?? null]
}

export type Memories = ReturnType<typeof createMemories>

/** For an account that closes. Their files are still there, and nothing uses them any more. */
export async function forgetMemoriesOf(tx: DatabasePort, owner: PersonId): Promise<void> {
  await tx.query('delete from memory where owner_id = $1', [owner])
}

/**
 * Whoever closes a circle or an account holds its circles first. So until this ends, nothing the owner may see can be
 * going in the middle of it. Those they have left count too: letters from there are still theirs.
 */
async function holdEveryCircleOf(tx: DatabasePort, owner: PersonId): Promise<void> {
  const circles = await tx.query<{ id: CircleId }>('select circle_id as id from circle_member where person_id = $1', [
    owner,
  ])
  await holdCircles(
    tx,
    circles.map(({ id }) => id),
  )
}

/** So it can't be changed or deleted halfway through. */
async function hold(tx: DatabasePort, memoryId: MemoryId): Promise<boolean> {
  return (await tx.query('select 1 from memory where id = $1 for update', [memoryId])).length > 0
}

async function shareWith(tx: DatabasePort, memoryId: MemoryId, circleIds: CircleId[]): Promise<void> {
  await tx.query(
    `insert into memory_circle (memory_id, circle_id) select $1, unnest($2::uuid[])
     on conflict (memory_id, circle_id) do nothing`,
    [memoryId, circleIds],
  )
}
