import type { DatabasePort } from '../../integrations/ports'

/** How long files are kept. The only place that says so. */
const KEEP_UNUSED = '1 day'
/** An upload link lasts an hour, and what was started then may still take a while to land. */
const KEEP_UPLOAD_OPEN = '2 hours'

const MOST_AT_ONCE = 100

/** Which files are due to be cleared, and why. How they are cleared is not decided here. */
const DUE = {
  /** Never finished, refused, or never put to use. */
  unused: `deleted_at is null and created_at < now() - interval '${KEEP_UNUSED}'
    and not exists (select 1 from person where person.picture_id = media.id)
    and not exists (select 1 from turn where turn.audio_path = media.path)`,
  /** Nothing can arrive through its link any more, so whatever came late can go. */
  uploadOver: `not upload_ended and (deleted_at is not null or status <> 'waiting')
    and greatest(created_at, coalesce(deleted_at, created_at)) < now() - interval '${KEEP_UPLOAD_OPEN}'`,
}
type Reason = keyof typeof DUE

export async function findDue(db: DatabasePort, reason: Reason): Promise<string[]> {
  const due = await db.query<{ id: string }>(
    `select id from media where ${DUE[reason]} order by created_at limit ${String(MOST_AT_ONCE)}`,
  )
  return due.map(({ id }) => id)
}

/** Asks again while holding on to the file, because somebody may just have put it to use. */
export async function isStillDue(tx: DatabasePort, reason: Reason, mediaId: string): Promise<boolean> {
  await tx.query('select 1 from media where id = $1 for update', [mediaId])
  const due = await tx.query(`select 1 from media where id = $1 and ${DUE[reason]}`, [mediaId])
  return due.length > 0
}
