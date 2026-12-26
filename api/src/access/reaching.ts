import { isTalking, isWaiting, mayHear } from './hearing'
import { isOpenBetween } from './knowing'
import type { Viewer } from './viewer'

/** Somebody without an account needs a link that still works, or used one, or an invitation they can still accept. */
const hasAWayIn = (thread: string) => `exists (
  select 1 from person asked where asked.id = ${thread}.teller_id and (
    asked.login_id is not null
    or exists (select 1 from link where link.thread_id = ${thread}.id and link.person_id = asked.id
                and (link.used_at is not null or (link.cancelled_at is null and link.expires_at > now())))
    or exists (select 1 from invitation
                where invitation.circle_id = ${thread}.circle_id and invitation.person_id = asked.id
                  and invitation.joined_at is null and invitation.declined_at is null and invitation.expires_at > now())))`

/**
 * Whether whoever was asked can still answer, as SQL over a thread under this name. `isSent` is enough before somebody
 * else is asked: then a question that is still being checked counts, and one for a child that still waits. Whether they blocked whoever asked is left out on
 * purpose. If the question waited for somebody else because of it, that would tell.
 */
const reaches = (thread: string, isSent = false) => `(
  exists (select 1 from circle_member place where place.circle_id = ${thread}.circle_id
           and place.person_id = ${thread}.teller_id and place.removed_at is null)
  and ${isOpenBetween({ circle: `${thread}.circle_id`, viewer: `${thread}.teller_id`, other: `${thread}.asked_by` })}
  and exists (select 1 from turn question join safety_check looked on looked.turn_id = question.id
               where question.thread_id = ${thread}.id and question.kind = 'question' and not question.is_kept_back
                 and ${isSent ? `looked.status in ('fine', 'checking', 'waiting', 'too_long')` : `looked.status = 'fine' and not ${isWaiting('question')}`})
  and ${hasAWayIn(thread)})`

/** Whether they told it already, as far as this viewer may know. */
const isTold = (thread: string, viewer: Viewer) => `exists (
  select 1 from turn join thread on thread.id = turn.thread_id
   where thread.id = ${thread}.id and turn.kind = 'story' and ${mayHear(viewer)})`

/** Those asked after the one in `thread`, as SQL. All of them came instead of the very first. */
const IS_LATER = `later.instead_of = coalesce(thread.instead_of, thread.id)
  and later.instead_number > coalesce(thread.instead_number, 0)`

/**
 * Whether a question waits for somebody else by now, as SQL over `thread`. While nobody who was asked instead can
 * answer, the first is waited for again. Only the first, whoever asked and whoever was asked instead notice any of it.
 */
export const isWithSomebodyElse = (viewer: Viewer) => `exists (
  select 1 from thread later where ${IS_LATER}
     and (${isTalking(viewer)} or later.teller_id = ${viewer}) and (${isTold('later', viewer)} or ${reaches('later')}))`

/** Whether somebody who was asked instead can't answer, as SQL over `thread`. Then nobody waits for them. */
export const isInVain = `(thread.instead_of is not null and not ${reaches('thread')})`

/** Kept back because of a child, and never answered. A new yes brings nothing back, so it can only be asked anew. */
const isGone = (thread: string, viewer: Viewer) => `(not ${isTold(thread, viewer)} and exists (
  select 1 from turn kept where kept.thread_id = ${thread}.id and kept.kind = 'question' and kept.is_kept_back))`

/**
 * The last one asked instead, as SQL over `thread`, and whether they may still answer, so that nobody else is asked. One
 * whose question is gone was never asked.
 */
export const lastAsked = (viewer: Viewer) => `(
  select json_build_object('threadId', later.id, 'tellerId', later.teller_id,
                           'isBusy', ${isTold('later', viewer)} or ${reaches('later', true)})
    from thread later where ${IS_LATER} and not ${isGone('later', viewer)} order by later.instead_number desc limit 1)`
