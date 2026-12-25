import type { MediaId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/** One file belongs to one place. These say which, as SQL over `media`. */
const IN_A_PROFILE = 'exists (select 1 from person where media.id in (person.picture_id, person.wanted_picture_id))'
const IN_A_TURN = 'exists (select 1 from turn where turn.audio_path = media.path)'
const IN_A_POST = 'exists (select 1 from post_media where post_media.media_id = media.id)'
const IN_A_LETTER = 'exists (select 1 from letter_media where letter_media.media_id = media.id)'
/** Its owner may still delete it by itself, and then the memory does without it. */
const IN_A_MEMORY = 'exists (select 1 from memory_thing where memory_thing.media_id = media.id)'
/** It can't go by itself either: taking the voice back takes it along. */
const IN_A_VOICE = 'exists (select 1 from voice where voice.media_id = media.id)'
const IN_A_DRAFT = 'exists (select 1 from letter_draft_media where letter_draft_media.media_id = media.id)'

/** Whatever becomes of the draft it may be in. */
export const UNUSED_BUT_FOR_DRAFTS = `not ${IN_A_PROFILE} and not ${IN_A_TURN} and not ${IN_A_POST} and not ${IN_A_LETTER} and not ${IN_A_MEMORY} and not ${IN_A_VOICE}`
export const UNUSED = `${UNUSED_BUT_FOR_DRAFTS} and not ${IN_A_DRAFT}`
/** A profile can do without its picture. A story, a post or a letter can't lose a part of itself. */
const MUST_STAY = `(${IN_A_TURN} or ${IN_A_POST} or ${IN_A_LETTER} or ${IN_A_DRAFT} or ${IN_A_VOICE})`

/**
 * Whether these can be put to use: their own, ready, and not in use anywhere. Until the transaction ends, nobody
 * else can use or delete them. A voice sample is free only to be lent.
 */
export async function areFree(
  tx: DatabasePort,
  owner: PersonId,
  mediaIds: MediaId[],
  asSample = false,
): Promise<boolean> {
  await hold(tx, mediaIds)
  const free = await tx.query(
    `select 1 from media
      where id = any($1::uuid[]) and owner_id = $2 and status = 'ready' and deleted_at is null and ${UNUSED}
        and (kind = 'voice_sample') = $3`,
    [mediaIds, owner, asSample],
  )
  return free.length === mediaIds.length
}

/** One recording, or only pages. Null for anything else. */
export async function letterSourceOf(tx: DatabasePort, mediaIds: MediaId[]): Promise<'speech' | 'pages' | null> {
  const kinds = await tx.query<{ kind: string }>('select kind from media where id = any($1::uuid[])', [mediaIds])
  if (kinds.every(({ kind }) => kind === 'page')) return 'pages'
  return kinds.length === 1 && kinds[0]?.kind === 'voice' ? 'speech' : null
}

/** Together. */
export async function bytesOf(tx: DatabasePort, mediaIds: MediaId[]): Promise<number> {
  const [all] = await tx.query<{ bytes: number }>(
    'select coalesce(sum(bytes), 0)::float8 as bytes from media where id = any($1::uuid[])',
    [mediaIds],
  )
  return all?.bytes ?? 0
}

export async function mustStay(tx: DatabasePort, mediaId: string): Promise<boolean> {
  await hold(tx, [mediaId])
  return (await tx.query(`select 1 from media where id = $1 and ${MUST_STAY}`, [mediaId])).length > 0
}

export async function isUnused(tx: DatabasePort, mediaId: string): Promise<boolean> {
  return (await tx.query(`select 1 from media where id = $1 and ${UNUSED}`, [mediaId])).length > 0
}

/** A statement of its own: only the next one is sure to see what somebody else has just finished. */
export async function hold(tx: DatabasePort, mediaIds: string[]): Promise<void> {
  await tx.query('select 1 from media where id = any($1::uuid[]) order by id for update', [mediaIds])
}
