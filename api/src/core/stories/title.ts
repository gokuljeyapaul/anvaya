import type { Input, PersonId, Thread } from '@anvaya/shared'
import { peopleWhoSee, startAnew } from '../../access/sight'
import { stillMay } from '../../access/still-may'
import { titledAtFor, titleFor } from '../../access/title'
import type { DatabasePort } from '../../integrations/ports'
import type { Checking } from '../safety'
import { isoTime } from '../time'
import type { Describe } from './describing'
import { findThread } from './threads'

interface TitleNeeds {
  db: DatabasePort
  safety: Pick<Checking, 'mark' | 'unmark' | 'settled'>
}

/** Later than any other title it has had, also within one millisecond. */
const NOW = `greatest(date_trunc('milliseconds', now()), titled_at + interval '1 millisecond', wanted_at + interval '1 millisecond')`

/** For one of the two talking. `look_again` when it isn't the title they saw, or somebody was quicker. */
export const createRenaming =
  ({ db, safety }: TitleNeeds, describe: Describe) =>
  async (
    actor: PersonId,
    { threadId, title, changedAt }: Input<'renameThread'>,
  ): Promise<Thread | 'not_found' | 'look_again'> => {
    const which = { kind: 'thread', id: threadId } as const

    /** Gives back since when it has the title that they read. */
    async function save(tx: DatabasePort): Promise<string> {
      // Also when the other gave the very same one.
      await safety.unmark(tx, which)
      const [saved] = await tx.query<{ at: string }>(
        title === null
          ? `update thread set title = null, titled_by = null, titled_at = ${NOW}, wanted_title = null, wanted_at = null
              where id = $1 returning ${isoTime('titled_at')} as at`
          : `update thread set wanted_title = $2, wanted_at = ${NOW} where id = $1 returning ${isoTime('wanted_at')} as at`,
        title === null ? [threadId] : [threadId, title],
      )
      if (!saved) throw new Error('A thread disappeared while being held')
      // A new one is only shown once it was looked at. What is taken away goes now.
      if (title === null) await startAnew(tx, await peopleWhoSee(tx, [which]))
      else await safety.mark(tx, which, actor)
      return saved.at
    }

    const saved = await db.transaction(async (tx) => {
      if (!(await stillMay(tx, actor, 'rename_thread', which))) return 'not_found'
      await tx.query('select 1 from thread where id = $1 for no key update', [threadId])
      const [seen] = await tx.query<{ title: string | null; at: string }>(
        `select ${titleFor('$2')} as title, ${isoTime(titledAtFor('$2'))} as at from thread where id = $1`,
        [threadId, actor],
      )
      if (!seen) return 'not_found'
      if (seen.at !== changedAt) return 'look_again'
      return { at: seen.title === title ? seen.at : await save(tx) }
    })
    if (typeof saved === 'string') return saved
    await safety.settled(which)
    const thread = await findThread(db, actor, threadId, describe)
    if (!thread) return 'not_found'
    return thread.changedAt === saved.at ? thread : 'look_again'
  }
