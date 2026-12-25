import type { CircleId, Input, LentVoice, MediaId, PersonId } from '@anvaya/shared'
import { isVoiceOpenTo } from '../../access/knowing'
import { isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { setConsent } from '../consent'
import type { MediaDoor } from '../media'
import { isoTime } from '../time'
import type { Trash } from '../trash'
import { endVoice, endVoiceIn, holdVoiceOf } from './ending'

export { endVoice, endVoiceIn, forgetVoicesIn } from './ending'

export interface VoicesNeeds {
  db: DatabasePort
  media: Pick<MediaDoor, 'isFreeSample'>
  trash: Trash
  background: (work: Promise<void>) => void
}

/** Who lent their voice, and to which circles. Owns: voice, voice_circle. */
export function createVoices({ db, media, trash, background }: VoicesNeeds) {
  return {
    see: (person: PersonId) => readVoice(db, person),

    /** The yes itself. A new sample takes the place of the old one and of everything read with it. */
    async lend(person: PersonId, input: Input<'lendVoice'>): Promise<LentVoice | null> {
      const { mediaId, circleIds } = input
      const lent = await db.transaction(async (tx) => {
        if (!(await isStillIn(tx, person, circleIds))) return null
        await mustStillBeHere(tx, person)
        const before = await holdVoiceOf(tx, person)
        if (before !== mediaId && !(await media.isFreeSample(tx, person, mediaId))) return null

        if (before !== null && before !== mediaId) await endVoice(tx, trash, person)
        await agree(tx, person, mediaId)
        await tx.query(
          `insert into voice_circle (person_id, circle_id) select $1, unnest($2::uuid[]) on conflict do nothing`,
          [person, circleIds],
        )
        for (const { id } of await circlesOf(tx, person)) {
          if (!circleIds.includes(id)) await endVoiceIn(tx, trash, person, id)
        }
        return readVoice(tx, person)
      })
      background(trash.empty())
      return lent
    },

    /** Works at once. Saying it again changes nothing. */
    async takeBack(person: PersonId): Promise<void> {
      await db.transaction((tx) => endVoice(tx, trash, person))
      background(trash.empty())
    },

    /** Only those this person may know of. */
    inCircle: (viewer: PersonId, circleId: CircleId) =>
      db.query<{ personId: PersonId; name: string }>(
        `select person.id as "personId", person.name
           from voice_circle join person on person.id = voice_circle.person_id
          where voice_circle.circle_id = $1
            and ${isVoiceOpenTo({ circle: 'voice_circle.circle_id', owner: 'person.id', listener: '$2' })}
          order by person.name, person.id`,
        [circleId, viewer],
      ),
  }
}

export type Voices = ReturnType<typeof createVoices>

async function agree(tx: DatabasePort, person: PersonId, mediaId: MediaId): Promise<void> {
  await tx.query(
    `insert into voice (person_id, media_id) values ($1, $2) on conflict (person_id) do update set agreed_at = now()`,
    [person, mediaId],
  )
  await setConsent(tx, person, { kind: 'voice_cloning', granted: true }, () => Promise.resolve())
}

const circlesOf = (db: DatabasePort, person: PersonId) =>
  db.query<{ id: CircleId; name: string }>(
    `select circle.id, circle.name from voice_circle join circle on circle.id = voice_circle.circle_id
      where voice_circle.person_id = $1 order by circle.name, circle.id`,
    [person],
  )

async function readVoice(db: DatabasePort, person: PersonId): Promise<LentVoice | null> {
  const [voice] = await db.query<Omit<LentVoice, 'circles'>>(
    `select media_id as "mediaId", ${isoTime('agreed_at')} as "agreedAt" from voice where person_id = $1`,
    [person],
  )
  return voice ? { ...voice, circles: await circlesOf(db, person) } : null
}
