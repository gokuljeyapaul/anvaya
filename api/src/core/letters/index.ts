import type { CircleId, Input, Language, Letter, LetterDraftId, LetterId, MediaId, PersonId } from '@anvaya/shared'
import { saidNotThem } from '../../access/knowing'
import { hasLanded, isOnItsWay } from '../../access/seeing-letters'
import { holdCircles, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { MediaDoor } from '../media'
import { createDrafts } from './drafts'
import type { FromDraft } from './drafts'
import { createLanding } from './landing'
import type { LandingNeeds } from './landing'
import { NOBODYS } from './leaving'
import { landedFor, readEnvelopes, readLetters } from './reading'
import { createTranslations } from './translations'
import { landingsOf } from './when'
import type { Correspondent, Landing, Landings, LetterTimes } from './when'

export { forgetDraftsOf, forgetOldDrafts, oldDraft } from './drafts'
export { forgetLettersIn, forgetLettersOf, handOverLetters, stopLetters } from './leaving'
export { readLetters } from './reading'
export type { LandedLetter } from './reading'
export type { LetterTimes } from './when'

export interface LettersNeeds extends LandingNeeds {
  media: Pick<MediaDoor, 'areFree' | 'letterSourceOf' | 'bytesOf' | 'drop' | 'emptyTrash'>
  times: LetterTimes
  /** Of these people, removes whoever nothing needs any more. */
  forgetUnneeded: (tx: DatabasePort, personIds: PersonId[]) => Promise<void>
  /** Has the landed ones noticed now, and not only at the next catch-up. */
  wake: () => void
}

/** Found out only after something had already changed. */
class NotSent extends Error {}

const TYPED: FromDraft = { mediaIds: null, from: null, language: null }

interface Contents {
  mediaIds: MediaId[]
  textFrom: NonNullable<Letter['textFrom']> | null
  /** Null for the one its writer uses. */
  language: Language | null
}

type Sent = Letter | 'not_found' | 'said_not_them' | Exclude<Landings, Landing[]>

/**
 * Letters, on their way and landed. Only `now` says what time it is here, never the database.
 * Owns: letter, letter_delivery, letter_media, letter_draft, letter_draft_media.
 */
export function createLetters(needs: LettersNeeds) {
  const { db, now, media, times, forgetUnneeded, wake } = needs
  const drafts = createDrafts(needs)

  async function see(viewer: PersonId, letterId: LetterId, on: DatabasePort = db): Promise<Letter | null> {
    const [letter] = await readLetters(on, viewer, [letterId], now())
    return letter ?? null
  }

  /** Files and all, as if it had never been. */
  async function drop(tx: DatabasePort, letterId: LetterId): Promise<void> {
    const files = await tx.query<{ id: MediaId }>(
      'select media_id as id from letter_media where letter_id = $1 order by media_id',
      [letterId],
    )
    const readers = await tx.query<{ id: PersonId }>(
      'select person_id as id from letter_delivery where letter_id = $1',
      [letterId],
    )
    await tx.query('delete from letter where id = $1', [letterId])
    for (const { id } of files) await media.drop(tx, id)
    await forgetUnneeded(
      tx,
      readers.map(({ id }) => id),
    )
  }

  /** What goes into it. Null when its draft isn't theirs. */
  async function contentsOf(
    tx: DatabasePort,
    sender: PersonId,
    { text, mediaIds: chosen, draftId }: Input<'sendLetter'>,
  ): Promise<Contents | null> {
    const draft = draftId === undefined ? TYPED : await drafts.use(tx, sender, draftId, chosen)
    if (!draft) return null
    const mediaIds = draft.mediaIds ?? chosen
    // The draft may already be undone by now, so this undoes everything.
    if (text === null && mediaIds.length === 0) throw new NotSent()
    if (!(await media.areFree(tx, sender, mediaIds))) throw new NotSent()
    return { mediaIds, textFrom: text === null ? null : draft.from, language: draft.language }
  }

  return {
    /** Nothing is saved unless all of it can be sent as asked. */
    async send(sender: PersonId, input: Input<'sendLetter'>): Promise<Sent> {
      const { circleId, to, sendAs } = input
      const send = async (tx: DatabasePort): Promise<Sent> => {
        const people = await holdPeople(tx, circleId)
        const me = people.find(({ id }) => id === sender)
        if (!me) return 'not_found'
        await mustStillBeHere(tx, sender)
        const readers = people.filter(({ id }) => id !== sender && (to === 'everyone' || to.personId === id))
        if (readers.length === 0) return 'invalid_request'
        if (to !== 'everyone' && (await saidNotThem(tx, { circleId, writer: sender, reader: to.personId }))) {
          return 'said_not_them'
        }

        const sentAt = now()
        const landings = landingsOf(sendAs, { sender: me, readers, sentAt, times })
        if (!Array.isArray(landings)) return landings
        const contents = await contentsOf(tx, sender, input)
        if (!contents) return 'invalid_request'

        const [letter] = await tx.query<{ id: LetterId }>(
          `insert into letter (from_id, circle_id, to_everyone, text, sent_at, text_from, language)
           select id, $2, $3, $4, $5, $6, coalesce($7, language) from person where id = $1 returning id`,
          [sender, circleId, to === 'everyone', input.text, sentAt.toISOString(), contents.textFrom, contents.language],
        )
        if (!letter) throw new Error('An insert returned no id')
        await address(tx, letter.id, landings)
        await enclose(tx, letter.id, contents.mediaIds)
        const saved = await see(sender, letter.id, tx)
        if (!saved) throw new Error('A letter disappeared while being sent')
        return saved
      }
      const sent = await db.transaction(send).catch((error: unknown) => {
        if (error instanceof NotSent) return 'invalid_request' as const
        throw error
      })
      if (sendAs === 'now') wake()
      if (input.draftId !== undefined) media.emptyTrash()
      return sent
    },

    see: (viewer: PersonId, letterId: LetterId) => see(viewer, letterId),
    /** Still to land for them. Says nothing of what is inside. */
    onTheWay: (reader: PersonId) => readEnvelopes(db, reader, now()),

    /** For its sender. Whoever would have told its reader is waited for, so it can't land and be gone as well. */
    async takeBack(letterId: LetterId): Promise<'taken_back' | 'letter_landed' | 'not_found'> {
      const outcome = await db.transaction(async (tx) => {
        if (!(await hold(tx, letterId))) return 'not_found'
        if (await isAnyDelivery(tx, letterId, hasLanded('letter_delivery', '$2'), now())) return 'letter_landed'
        await drop(tx, letterId)
        return 'taken_back'
      })
      media.emptyTrash()
      return outcome
    },

    /** From their own side. When nobody has it any more, it is deleted. */
    async remove(person: PersonId, letterId: LetterId): Promise<'removed' | 'invalid_request' | 'not_found'> {
      const outcome = await db.transaction(async (tx) => {
        const letter = await hold(tx, letterId)
        if (!letter) return 'not_found'
        const isSender = letter.from === person
        if (isSender && (await isAnyDelivery(tx, letterId, isOnItsWay('letter_delivery', '$2'), now()))) {
          return 'invalid_request'
        }
        const [table, whose] = isSender
          ? ['letter', 'id = $1 and from_id']
          : ['letter_delivery', 'letter_id = $1 and person_id']
        const removed = await tx.query(
          `update ${table} set removed_at = $3 where ${whose} = $2 and removed_at is null returning 1`,
          [letterId, person, now().toISOString()],
        )
        // Pressed twice.
        if (removed.length === 0) return 'not_found'
        const nobodys = await tx.query(`select 1 from letter where id = $1 and ${NOBODYS}`, [letterId])
        if (nobodys.length > 0) await drop(tx, letterId)
        return 'removed'
      })
      media.emptyTrash()
      return outcome
    },

    /** Those that landed for them since then, the newest first. */
    landedFor: (reader: PersonId, since: Date) => landedFor(db, reader, { since, now: now() }),

    startDraft: drafts.start,
    seeDraft: (draftId: LetterDraftId) => drafts.see(draftId),
    ...createTranslations(needs),
    ...createLanding(needs),
  }
}

export type Letters = ReturnType<typeof createLetters>

/** Everyone in the circle. Until the transaction ends, nobody can leave, be taken out or close it. */
async function holdPeople(tx: DatabasePort, circleId: CircleId): Promise<Correspondent[]> {
  await holdCircles(tx, [circleId])
  return tx.query<Correspondent>(
    `select person.id, person.time_zone as "timeZone",
            case when person.city_name is not null
              then json_build_object('name', person.city_name, 'country', person.city_country) end as city
       from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.removed_at is null
      order by member.person_id for share of member`,
    [circleId],
  )
}

/** The letter and all its deliveries. What a worker just did to them shows only in the next question. */
async function hold(tx: DatabasePort, letterId: LetterId): Promise<{ from: PersonId } | null> {
  const [letter] = await tx.query<{ from: PersonId }>('select from_id as "from" from letter where id = $1 for update', [
    letterId,
  ])
  await tx.query('select 1 from letter_delivery where letter_id = $1 order by id for update', [letterId])
  return letter ?? null
}

async function isAnyDelivery(tx: DatabasePort, letterId: LetterId, isSo: string, now: Date): Promise<boolean> {
  const rows = await tx.query(`select 1 from letter_delivery where letter_id = $1 and ${isSo} limit 1`, [
    letterId,
    now.toISOString(),
  ])
  return rows.length > 0
}

async function address(tx: DatabasePort, letterId: LetterId, landings: Landing[]): Promise<void> {
  await tx.query(
    `insert into letter_delivery (letter_id, person_id, lands_at, lands_on)
     select $1, person_id, lands_at, lands_on
       from unnest($2::uuid[], $3::timestamptz[], $4::date[]) as landing (person_id, lands_at, lands_on)`,
    [
      letterId,
      landings.map(({ personId }) => personId),
      landings.map(({ at }) => at.toISOString()),
      landings.map(({ on }) => on),
    ],
  )
}

async function enclose(tx: DatabasePort, letterId: LetterId, mediaIds: MediaId[]): Promise<void> {
  await tx.query(
    `insert into letter_media (letter_id, media_id, place)
     select $1, chosen.id, chosen.place - 1 from unnest($2::uuid[]) with ordinality as chosen (id, place)`,
    [letterId, mediaIds],
  )
}
