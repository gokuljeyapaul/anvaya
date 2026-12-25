import type { CircleId, MediaId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { setConsent } from '../consent'
import { dropMedia } from '../media'
import { forgetReadingsIn, forgetReadingsInVoice } from '../readings'
import type { Trash } from '../trash'

type Bin = Pick<Trash, 'add'>

/**
 * Comes first in every change to somebody's voice, so two at once take turns. Gives back their sample, if they lent
 * one.
 */
export async function holdVoiceOf(tx: DatabasePort, person: PersonId): Promise<MediaId | null> {
  await tx.query('select 1 from person where id = $1 for no key update', [person])
  const [voice] = await tx.query<{ mediaId: MediaId }>('select media_id as "mediaId" from voice where person_id = $1', [
    person,
  ])
  return voice?.mediaId ?? null
}

/** The no itself. Whatever is being read in their voice finds nothing to go on with, and leaves nothing. */
export async function endVoice(tx: DatabasePort, trash: Bin, person: PersonId): Promise<void> {
  const sample = await holdVoiceOf(tx, person)
  if (sample === null) return
  // Before the readings: whoever is just asking for one holds on to this, and is waited for.
  await tx.query('select 1 from voice_circle where person_id = $1 order by circle_id for update', [person])
  await forgetReadingsInVoice(tx, trash, person)
  await tx.query('delete from voice_circle where person_id = $1', [person])
  await tx.query('delete from voice where person_id = $1', [person])
  await dropMedia(tx, trash, sample)
  await setConsent(tx, person, { kind: 'voice_cloning', granted: false }, () => Promise.resolve())
}

/** In one circle. After the last one nobody may use it any more, so nothing of it is kept. */
export async function endVoiceIn(tx: DatabasePort, trash: Bin, person: PersonId, circleId: CircleId): Promise<void> {
  await holdVoiceOf(tx, person)
  const lent = await tx.query('select 1 from voice_circle where person_id = $1 and circle_id = $2 for update', [
    person,
    circleId,
  ])
  if (lent.length === 0) return
  await forgetReadingsInVoice(tx, trash, person, circleId)
  await tx.query('delete from voice_circle where person_id = $1 and circle_id = $2', [person, circleId])
  const others = await tx.query('select 1 from voice_circle where person_id = $1 limit 1', [person])
  if (others.length === 0) await endVoice(tx, trash, person)
}

/** For a circle that closes. It must be locked `for update` by now. Everything read aloud there goes too. */
export async function forgetVoicesIn(tx: DatabasePort, trash: Bin, circleId: CircleId): Promise<void> {
  const lenders = await tx.query<{ id: PersonId }>(
    'select person_id as id from voice_circle where circle_id = $1 order by person_id',
    [circleId],
  )
  for (const { id } of lenders) await endVoiceIn(tx, trash, id, circleId)
  await forgetReadingsIn(tx, trash, circleId)
}
