import type { CircleId, Input, LetterId, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { forgetSentOnce } from '../../access/sent-once'
import { forgetScreensOf, peopleIn, peopleWhoSee, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { forgetChildrenIn, forgetEveryChildOf } from '../children'
import { forgetConsentOf } from '../consent'
import { forgetConversationsOf, forgetShareOf } from '../helper'
import { forgetDraftsOf, forgetLettersIn, forgetLettersOf } from '../letters'
import { forgetPasskeysOf } from '../passkeys'
import { forgetSpendingOf } from '../../jobs'
import { forgetMediaOf } from '../media'
import { forgetMemoriesOf } from '../memories'
import { forgetPostsOf } from '../posts'
import { forgetWaitingIn } from '../sharing'
import { forgetWhoAsked } from '../readings'
import { forgetSafetyOf } from '../safety'
import { forgetStoriesIn, forgetStoriesOf } from '../stories'
import type { ClosingNeeds } from '../stories'
import { forgetTagsOf } from '../tags'
import { forgetSeenBy, forgetSeenIn } from '../timelines'
import type { Trash } from '../trash'
import { endVoice, forgetVoicesIn } from '../voices'
import { forgetWordsOf } from '../words'
import { forgetUnneeded } from './forgetting'

export interface CircleNeeds extends ClosingNeeds {
  now: () => Date
}

export interface CloseNeeds extends CircleNeeds {
  db: DatabasePort
  trash: Trash
  background: (work: Promise<void>) => void
  /** Notes that a login has to go at the sign-in service too, as part of the caller's transaction. */
  noteClosed: (tx: DatabasePort, loginId: string) => Promise<void>
  /** Starts work on what has just been noted. Nobody waits for it. */
  wake: () => void
}

/** Closing a circle or an account. All of it happens at once, or none of it. Files follow a moment later. */
export function createClosing(needs: CloseNeeds) {
  const { db, trash, now, background, noteClosed, wake } = needs

  return {
    async circle(
      actor: PersonId,
      { circleId, name }: Omit<Input<'closeCircle'>, 'proof'>,
    ): Promise<'closed' | 'not_found' | 'invalid_request'> {
      const outcome = await db.transaction(async (tx) => {
        const [circle] = await tx.query<{ names: (string | null)[] }>(
          'select array[name, wanted_name] as names from circle where id = $1 for update',
          [circleId],
        )
        if (!circle || !(await isStillCore(tx, actor, circleId))) return 'not_found'
        if (!circle.names.includes(name)) return 'invalid_request'
        await closeCircle(tx, circleId, needs)
        return 'closed'
      })
      background(trash.empty())
      return outcome
    },

    /** Closing it again changes nothing. */
    async account(person: PersonId): Promise<'closed' | 'last_core_member'> {
      const close = async (tx: DatabasePort) => {
        const locked = await lockCirclesOf(tx, person)
        const circles = await circlesOf(tx, person)
        if (circles.some(({ isLastCore, hasOthers }) => isLastCore && hasOthers)) return 'last_core_member'
        if (await runsAShutOne(tx, person)) return 'last_core_member'

        await startAnew(tx, await whoKnows(tx, person, locked))
        // First, as when they take it back themselves, so the two can't wait for each other.
        await endVoice(tx, trash, person)
        for (const { id, hasOthers } of circles) if (!hasOthers) await closeCircle(tx, id, needs)
        const others = await forgetStoriesOf(tx, person, needs)
        const [login] = await tx.query<{ id: string | null }>(
          'select login_id as id from person where id = $1 for update',
          [person],
        )
        // Somebody pressed it twice.
        if (!login?.id) return 'closed'
        const still = await circlesOf(tx, person)
        if (still.some(({ id }) => !locked.includes(id))) throw new JoinedMeanwhile()

        const readers = await forgetThings(tx, person)
        await noteClosed(tx, login.id)
        await forgetUnneeded(tx, trash, [person, ...others, ...readers])
        return 'closed'
      }
      const outcome = await untilNobodyJoins(() => db.transaction(close))
      wake()
      background(trash.empty())
      return outcome
    },
  }

  /**
   * Whoever answered their question or wrote to them keeps that, so a row without a name may have to stay behind.
   * Gives back whom they wrote to.
   */
  async function forgetThings(tx: DatabasePort, person: PersonId): Promise<PersonId[]> {
    await forgetConversationsOf(tx, person)
    await forgetShareOf(tx, person)
    await forgetSpendingOf(tx, person)
    await forgetSentOnce(tx, person)
    await forgetPasskeysOf(tx, person)
    await forgetEveryChildOf(tx, { person, now: now() })
    await forgetWordsOf(tx, person)
    await forgetWhoAsked(tx, person)
    await forgetConsentOf(tx, person)
    await forgetDraftsOf(tx, person)
    await forgetMemoriesOf(tx, person)
    await forgetPostsOf(tx, person)
    const readers = await forgetLettersOf(tx, trash, person, now())
    await tx.query(
      `update person set name = null, login_id = null, city_name = null, city_country = null, time_zone = null,
              picture_id = null, wanted_name = null, wanted_picture_id = null, wanted_city = null, agreed_at = null,
              opened_again_at = null
        where id = $1`,
      [person],
    )
    await forgetSafetyOf(tx, person)
    await forgetMediaOf(tx, trash, person)
    // Never by an email, because anybody can type somebody else's.
    await tx.query('delete from invitation where $1 in (person_id, invited_by)', [person])
    await forgetSeenBy(tx, person)
    await forgetMembership(tx, person)
    await forgetScreensOf(tx, person)
    return readers
  }
}

/** They joined or started a circle after the others were locked. Nothing has changed yet. */
class JoinedMeanwhile extends Error {
  override readonly name = 'JoinedMeanwhile'
}

const MOST_TRIES = 5

async function untilNobodyJoins<T>(close: () => Promise<T>, tries = 1): Promise<T> {
  try {
    return await close()
  } catch (error) {
    if (!(error instanceof JoinedMeanwhile) || tries === MOST_TRIES) throw error
    return untilNobodyJoins(close, tries + 1)
  }
}

export type Closing = ReturnType<typeof createClosing>

/**
 * The circle must be locked `for update` by now. Posts stay with their authors, and only stop being shared here.
 * Members, their children, what they call each other and invitations go with the circle itself.
 */
export async function closeCircle(tx: DatabasePort, circleId: CircleId, needs: CircleNeeds): Promise<void> {
  const withoutLogin = await tx.query<{ id: PersonId }>(
    `select person.id from circle_member join person on person.id = circle_member.person_id
      where circle_id = $1 and login_id is null`,
    [circleId],
  )
  await startAnew(tx, await peopleIn(tx, [circleId]))
  await forgetVoicesIn(tx, needs.trash, circleId)
  await forgetStoriesIn(tx, circleId, needs)
  const readers = await forgetLettersIn(tx, needs.trash, circleId, needs.now())
  await forgetSeenIn(tx, circleId, null)
  await forgetChildrenIn(tx, circleId, needs.now())
  await forgetWaitingIn(tx, circleId)
  await tx.query('delete from circle where id = $1', [circleId])
  await forgetUnneeded(tx, needs.trash, [...withoutLogin.map(({ id }) => id), ...readers])
}

/** Everybody who may have something of theirs: whoever is in a circle where they were, and whoever got a letter. */
async function whoKnows(tx: DatabasePort, person: PersonId, circleIds: CircleId[]): Promise<PersonId[]> {
  const letters = await tx.query<{ id: LetterId }>('select id from letter where from_id = $1', [person])
  const readers = await peopleWhoSee(
    tx,
    letters.map(({ id }) => ({ kind: 'letter', id })),
  )
  return [...(await peopleIn(tx, circleIds)), ...readers]
}

/** Also those they have left, because their stories are still there. */
async function lockCirclesOf(tx: DatabasePort, person: PersonId): Promise<CircleId[]> {
  const locked = await tx.query<{ id: CircleId }>(
    `select id from circle where id in (select circle_id from circle_member where person_id = $1)
      order by id for update`,
    [person],
  )
  return locked.map(({ id }) => id)
}

interface Mine {
  id: CircleId
  hasOthers: boolean
  isLastCore: boolean
}

function circlesOf(tx: DatabasePort, person: PersonId): Promise<Mine[]> {
  const another = `select 1 from circle_member other
    where other.circle_id = mine.circle_id and other.person_id <> mine.person_id and other.removed_at is null`
  return tx.query<Mine>(
    `select circle_id as id, exists (${another}) as "hasOthers",
            role = 'core' and not exists (${another} and other.role = 'core') as "isLastCore"
       from circle_member mine where person_id = $1 and removed_at is null order by circle_id`,
    [person],
  )
}

/** One that an admin closed for now, where others would have nobody to run it once it opens again. */
async function runsAShutOne(tx: DatabasePort, person: PersonId): Promise<boolean> {
  const another = `select 1 from circle_member other
    where other.circle_id = circle.id and other.person_id <> mine.person_id and other.removed_at = circle.shut_at`
  const found = await tx.query(
    `select 1 from circle_member mine join circle on circle.id = mine.circle_id and mine.removed_at = circle.shut_at
      where mine.person_id = $1 and mine.role = 'core' and exists (${another}) and not exists (${another} and other.role = 'core')
        and not exists (select 1 from admin_closure join admin_case on admin_case.id = case_id
                         where of = 'circle' and state = 'for_good' and circle.id = any(circle_ids)) limit 1`,
    [person],
  )
  return found.length > 0
}

/**
 * Where a question of theirs stays, they are someone who left. So does what they said about others: what they had opened
 * stays open, and nothing else opens because they have gone.
 */
async function forgetMembership(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('update circle_member set invited_by = null where invited_by = $1', [person])
  await tx.query('delete from member_confirmation where person_id = $1', [person])
  await forgetTagsOf(tx, person)
  await tx.query('delete from call_name where $1 in (caller_id, person_id)', [person])
  await tx.query(
    `delete from circle_member where person_id = $1 and not exists (
       select 1 from thread
        where thread.circle_id = circle_member.circle_id and $1 in (thread.asked_by, thread.teller_id))`,
    [person],
  )
  await tx.query(
    `update circle_member set removed_at = coalesce(removed_at, now()), role = 'member', was_here_before = false,
            invited_by = null, pin = null
      where person_id = $1`,
    [person],
  )
}
