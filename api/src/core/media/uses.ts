import type { MediaId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/** One file belongs to one place. These say which, as SQL over `media`. */
const IN_A_PROFILE = 'exists (select 1 from person where person.picture_id = media.id)'
const IN_A_TURN = 'exists (select 1 from turn where turn.audio_path = media.path)'
const IN_A_POST = 'exists (select 1 from post_media where post_media.media_id = media.id)'
const IN_A_LETTER = 'exists (select 1 from letter_media where letter_media.media_id = media.id)'

export const UNUSED = `not ${IN_A_PROFILE} and not ${IN_A_TURN} and not ${IN_A_POST} and not ${IN_A_LETTER}`
/** A profile can do without its picture. A story, a post or a letter can't lose a part of itself. */
const MUST_STAY = `(${IN_A_TURN} or ${IN_A_POST} or ${IN_A_LETTER})`

/**
 * Whether these can be put to use: their own, ready, and not in use anywhere. Until the transaction ends, nobody
 * else can use or delete them.
 */
export async function areFree(tx: DatabasePort, owner: PersonId, mediaIds: MediaId[]): Promise<boolean> {
  await hold(tx, mediaIds)
  const free = await tx.query(
    `select 1 from media
      where id = any($1::uuid[]) and owner_id = $2 and status = 'ready' and deleted_at is null and ${UNUSED}`,
    [mediaIds, owner],
  )
  return free.length === mediaIds.length
}

export async function mustStay(tx: DatabasePort, mediaId: string): Promise<boolean> {
  await hold(tx, [mediaId])
  return (await tx.query(`select 1 from media where id = $1 and ${MUST_STAY}`, [mediaId])).length > 0
}

export async function isUnused(tx: DatabasePort, mediaId: string): Promise<boolean> {
  return (await tx.query(`select 1 from media where id = $1 and ${UNUSED}`, [mediaId])).length > 0
}

/** A statement of its own: only the next one is sure to see what somebody else has just finished. */
async function hold(tx: DatabasePort, mediaIds: string[]): Promise<void> {
  await tx.query('select 1 from media where id = any($1::uuid[]) order by id for update', [mediaIds])
}
