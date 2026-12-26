import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { keepForThePolice } from './child-case'
import { closeForAChild } from './closing-for-a-child'
import type { Looking } from './looking'
import { contentOf, holdThing } from './things'
import type { SharedFile, Thing } from './things'

export interface LeftNeeds {
  db: DatabasePort
  linkSecret: string
  tellAdmins: TellAdmins
  now: () => Date
}

interface Left {
  thing: Thing
  authorId: PersonId | null
  authorName: string | null
}

/** Nobody could look at it for so long. Its files go then too. */
const GIVEN_UP = `interval '7 days'`

/**
 * Something that was deleted or changed before anybody had looked at it. To its author it is gone. If it may involve a
 * child, it is kept, and otherwise its files go now. Never throws. Owns: safety_left.
 */
export async function lookAtLeft(
  { db, linkSecret, tellAdmins, now }: LeftNeeds,
  looking: Looking,
  id: string,
): Promise<void> {
  const [left] = await db.query<Left>(
    `select thing, author_id as "authorId", author_name as "authorName" from safety_left where id = $1`,
    [id],
  )
  if (!left) return
  const thing = { ...left.thing, author: left.authorId, files: left.thing.files.map(asItArrived) }
  try {
    const seen = await looking.at(thing)
    await db.transaction(async (tx) => {
      await holdThing(tx, thing)
      if (seen.about === 'child_sexual') {
        await keepForThePolice(tx, thing, left.authorName)
        await tellAdmins(tx, { ...thing, content: await contentOf(linkSecret, left.thing), about: seen.about }, 'child')
        await closeForAChild(tx, thing, now())
      }
      await tx.query('delete from safety_left where id = $1', [id])
    })
  } catch {
    // Whatever it was, it is tried again later.
    await db.query(`delete from safety_left where id = $1 and left_at < now() - ${GIVEN_UP}`, [id])
  }
}

/** Nobody makes the clean copy of something that is gone. */
const asItArrived = (file: SharedFile): SharedFile =>
  file.status === 'waiting' ? { ...file, path: file.uploadPath ?? file.path, status: 'ready' } : file
