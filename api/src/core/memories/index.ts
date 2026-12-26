import type { CircleId, Input, Memory, MemoryId, PersonId } from '@anvaya/shared'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { holdEveryPlaceOf, isLeftBehind, isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { isStillToCome } from '../posts'
import { isTakenOut } from '../safety'
import type { Checking } from '../safety'
import { CHANGED_AT, readMemory } from './reading'
import { filesLeftOut, filesOf, mayPut, putIn } from './things'
import type { MediaNeeds } from './things'

export { readMemories } from './reading'

export interface MemoriesNeeds {
  db: DatabasePort
  media: MediaNeeds
  now: () => Date
  safety: Pick<Checking, 'mark' | 'settled'>
}

type Refused = 'not_found' | 'invalid_request'

/** What people gather under a title, for themselves and their circles. Owns: memory, memory_circle, memory_thing. */
export function createMemories({ db, media, now, safety }: MemoriesNeeds) {
  async function readOwn(tx: DatabasePort, owner: PersonId, memoryId: MemoryId): Promise<Memory> {
    const memory = await readMemory(tx, owner, memoryId, now())
    if (!memory) throw new Error('A memory disappeared while being saved')
    return memory
  }

  /** As it is once it was looked at, or while it still is. */
  async function checked<No extends string>(owner: PersonId, changed: Memory | No): Promise<Memory | No> {
    if (typeof changed === 'string' || changed.circles?.length === 0) return changed
    await safety.settled({ kind: 'memory', id: changed.id })
    return (await readMemory(db, owner, changed.id, now())) ?? changed
  }

  return {
    see: (viewer: PersonId, memoryId: MemoryId) => readMemory(db, viewer, memoryId, now()),

    /** Nothing is saved unless all of it can be, as asked. */
    async create(
      owner: PersonId,
      input: Input<'createMemory'>,
      sending?: Sending,
    ): Promise<Memory | 'invalid_request'> {
      const { happened, things, circleIds } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const create = async (tx: DatabasePort) => {
        await holdEveryPlaceOf(tx, owner)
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
        await safety.mark(tx, { kind: 'memory', id: memory.id })
        return readOwn(tx, owner, memory.id)
      }
      const created = await db.transaction(onceOnly(sending, create))
      return checked(owner, created)
    },

    /**
     * Its words and its things. A file that is left out had no other place, so it is deleted. `left_circle` while it is
     * shared with a circle its owner is no longer in, and `look_again` when it has changed since they saw it.
     */
    async change(
      owner: PersonId,
      input: Input<'changeMemory'>,
    ): Promise<Memory | Refused | 'left_circle' | 'look_again'> {
      const { memoryId, happened, things } = input
      if (happened && isStillToCome(happened)) return 'invalid_request'
      const outcome = await db.transaction(async (tx) => {
        await holdEveryPlaceOf(tx, owner)
        // While it is there, so is its owner.
        const before = await hold(tx, memoryId)
        if (!before) return 'not_found'
        if (await isLeftBehind(tx, owner, { memoryId })) return 'left_circle'
        if (before.changedAt !== input.changedAt) return 'look_again'
        if (!(await mayPut(tx, owner, things, now()))) return 'invalid_request'
        const leftOut = await filesLeftOut(tx, media, { owner, memoryId, things })
        if (!leftOut) return 'invalid_request'

        await tx.query(
          `update memory set title = $2, text = $3, happened_year = $4, happened_month = $5, happened_day = $6,
                  changed_at = greatest(date_trunc('milliseconds', now()), changed_at + interval '1 millisecond')
            where id = $1`,
          [memoryId, ...inColumns(input)],
        )
        await putIn(tx, memoryId, things)
        for (const id of leftOut) await media.drop(tx, id)
        await safety.mark(tx, { kind: 'memory', id: memoryId })
        return readOwn(tx, owner, memoryId)
      })
      media.emptyTrash()
      return checked(owner, outcome)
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
    async share(
      owner: PersonId,
      { memoryId, circleId }: Input<'shareMemory'>,
    ): Promise<'shared' | 'taken_out' | Refused> {
      const which = { kind: 'memory', id: memoryId } as const
      const shared = await db.transaction(async (tx) => {
        if (!(await isStillIn(tx, owner, [circleId]))) return 'invalid_request'
        if (!(await hold(tx, memoryId))) return 'not_found'
        if (await isTakenOut(tx, which, [circleId])) return 'taken_out'
        await shareWith(tx, memoryId, [circleId])
        await safety.mark(tx, which)
        return 'shared'
      })
      if (shared === 'shared') await safety.settled(which)
      return shared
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

/** So it can't be changed or deleted halfway through. */
async function hold(tx: DatabasePort, memoryId: MemoryId): Promise<{ changedAt: string } | null> {
  const [memory] = await tx.query<{ changedAt: string }>(
    `select ${CHANGED_AT} as "changedAt" from memory where id = $1 for update`,
    [memoryId],
  )
  return memory ?? null
}

async function shareWith(tx: DatabasePort, memoryId: MemoryId, circleIds: CircleId[]): Promise<void> {
  await tx.query(
    `insert into memory_circle (memory_id, circle_id) select $1, unnest($2::uuid[])
     on conflict (memory_id, circle_id) do nothing`,
    [memoryId, circleIds],
  )
}
