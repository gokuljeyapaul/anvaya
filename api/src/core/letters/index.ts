import type { CircleId, Input, Letter, LetterDraftId, LetterId, MediaId, Output, PersonId } from '@anvaya/shared'
import { saidNotThem } from '../../access/knowing'
import { hasLanded, isOnItsWay, waitsForItsSender } from '../../access/seeing-letters'
import { hasBlocked, OWN_CITY } from '../../access/safe'
import { whyNotForChild } from '../../access/own-child'
import type { NotForChild } from '../../access/own-child'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { whileWatched } from '../../access/sight'
import { holdCircles, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { MediaDoor } from '../media'
import type { Checking } from '../safety'
import { createDrafts, orUnusable } from './drafts'
import { createLanding, waitForAChild } from './landing'
import type { LandingNeeds } from './landing'
import { NOBODYS } from './leaving'
import { countSentOnTheWay, landedFor, readEnvelopes, readLetters } from './reading'
import { createTranslations } from './translations'
import { landingsOf } from './when'
import type { Correspondent, Landing, Landings, LetterTimes } from './when'

export { forgetDraftsOf, forgetOldDrafts, oldDraft, orUnusable } from './drafts'
export type { Contents } from './drafts'
export { forgetLettersIn, forgetLettersOf, handOverLetters, stopLetters, stopLettersFor } from './leaving'
export { A_LETTER_HAS_LANDED } from './landing'
export { readLetters } from './reading'
export type { LandedLetter } from './reading'
export type { LetterTimes } from './when'

export interface LettersNeeds extends LandingNeeds {
  media: Pick<MediaDoor, 'areFree' | 'letterSourceOf' | 'bytesOf' | 'drop' | 'emptyTrash'>
  times: LetterTimes
  /** How long one for a child waits before its reader hears of it. */
  shareWaitMinutes: number
  safety: Pick<Checking, 'mark' | 'settled'>
  /** Of these people, removes whoever nothing needs any more. */
  forgetUnneeded: (tx: DatabasePort, personIds: PersonId[]) => Promise<void>
  /** Has the landed ones noticed now, and not only at the next catch-up. */
  wake: () => void
}

type Sent = Letter | NotForChild | 'said_not_them' | 'you_blocked_them' | Exclude<Landings, Landing[]>

/**
 * Letters, on their way and landed. Only `now` says what time it is here, never the database, but for one
 * for a child: how long that waits before anybody hears of it is up to the database's clock.
 * Owns: letter, letter_delivery, letter_media, letter_draft, letter_draft_media.
 */
export function createLetters(needs: LettersNeeds) {
  const { db, now, media, times, safety, forgetUnneeded, wake } = needs
  const drafts = createDrafts(needs)

  async function see(viewer: PersonId, letterId: LetterId, on: DatabasePort = db): Promise<Letter | null> {
    const [letter] = await readLetters(on, viewer, [letterId], now())
    return letter ?? null
  }

  async function whyNotTo(tx: DatabasePort, circleId: CircleId, writer: PersonId, reader: PersonId) {
    if (await saidNotThem(tx, { circleId, writer, reader })) return 'said_not_them'
    return (await hasBlocked(tx, writer, reader)) ? 'you_blocked_them' : null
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
    await whileWatched(tx, [{ kind: 'letter', id: letterId, now: now() }], () =>
      tx.query('delete from letter where id = $1', [letterId]),
    )
    for (const { id } of files) await media.drop(tx, id)
    await forgetUnneeded(
      tx,
      readers.map(({ id }) => id),
    )
  }

  return {
    /** Nothing is saved unless all of it can be sent as asked. */
    async send(sender: PersonId, input: Input<'sendLetter'>, sending?: Sending): Promise<Sent> {
      const { circleId, to, sendAs, forChildId } = input
      const send = async (tx: DatabasePort): Promise<Sent> => {
        const notForChild = await whyNotForChild(tx, sender, { forChildId, circleIds: [circleId], holdsEveryone: true })
        if (notForChild) return notForChild
        const people = await holdPeople(tx, circleId)
        const me = people.find(({ id }) => id === sender)
        if (!me) return 'not_found'
        await mustStillBeHere(tx, sender)
        const readers = people.filter(({ id }) => id !== sender && (to === 'everyone' || to.personId === id))
        if (readers.length === 0) return 'invalid_request'
        const refusal = to === 'everyone' ? null : await whyNotTo(tx, circleId, sender, to.personId)
        if (refusal) return refusal

        const sentAt = now()
        const landings = landingsOf(sendAs, { sender: me, readers, sentAt, times })
        if (!Array.isArray(landings)) return landings
        const contents = await drafts.contentsOf(tx, sender, input)

        const [letter] = await tx.query<{ id: LetterId }>(
          `insert into letter (from_id, circle_id, to_everyone, text, sent_at, text_from, child_id, language)
           select id, $2, $3, $4, $5, $6, $7, coalesce($8, language) from person where id = $1 returning id`,
          [
            sender,
            circleId,
            to === 'everyone',
            input.text,
            sentAt.toISOString(),
            contents.textFrom,
            forChildId ?? null,
            contents.language,
          ],
        )
        if (!letter) throw new Error('An insert returned no id')
        await address(tx, letter.id, landings)
        await waitForAChild(tx, letter.id, needs.shareWaitMinutes)
        await enclose(tx, letter.id, contents.mediaIds)
        await safety.mark(tx, { kind: 'letter', id: letter.id })
        const saved = await see(sender, letter.id, tx)
        if (!saved) throw new Error('A letter disappeared while being sent')
        return saved
      }
      const sent = await db.transaction(onceOnly(sending, send)).catch(orUnusable)
      if (input.draftId !== undefined) media.emptyTrash()
      if (typeof sent === 'string' || !('id' in sent)) return sent
      await safety.settled({ kind: 'letter', id: sent.id })
      if (sendAs === 'now') wake()
      return (await see(sender, sent.id)) ?? sent
    },

    see: (viewer: PersonId, letterId: LetterId) => see(viewer, letterId),
    /** Still to land for them. Says nothing of what is inside. */
    /** What is coming to somebody, and how many of their own are still going. */
    async onTheWay(person: PersonId): Promise<Output<'seeEnvelopes'>> {
      const [items, sentOnTheWay] = await Promise.all([
        readEnvelopes(db, person, now()),
        countSentOnTheWay(db, person, now()),
      ])
      return { items, next: null, ...(sentOnTheWay > 0 && { sentOnTheWay }) }
    },

    /** For its sender. One that waits for their yes has reached nobody yet. Whoever would have told its reader is waited for, so it can't land and be gone as well. */
    async takeBack(letterId: LetterId): Promise<'taken_back' | 'letter_landed' | 'not_found'> {
      const outcome = await db.transaction(async (tx) => {
        if (!(await hold(tx, letterId))) return 'not_found'
        if (await isAnyDelivery(tx, letterId, IS_THERE, now())) return 'letter_landed'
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
        const removed = await whileWatched(tx, [{ kind: 'letter', id: letterId, now: now() }], () =>
          tx.query(`update ${table} set removed_at = $3 where ${whose} = $2 and removed_at is null returning 1`, [
            letterId,
            person,
            now().toISOString(),
          ]),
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
    /** For a post that was spoken or handwritten, too. */
    contentsOf: drafts.contentsOf,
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
            ${OWN_CITY} as city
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

/** Somebody can open it. */
const IS_THERE = `${hasLanded('letter_delivery', '$2')} and not ${waitsForItsSender('letter_delivery')}`

async function isAnyDelivery(tx: DatabasePort, letterId: LetterId, isSo: string, now: Date): Promise<boolean> {
  const rows = await tx.query(
    `select 1 from letter_delivery join letter on letter.id = letter_id where letter_id = $1 and ${isSo} limit 1`,
    [letterId, now.toISOString()],
  )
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
