import { isTalking, mayHear } from './hearing'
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
 * else is asked: then a question that is still being checked counts. Whether they blocked whoever asked is left out on
 * purpose. If the question waited for somebody else because of it, that would tell.
 */
const reaches = (thread: string, isSent = false) => `(
  exists (select 1 from circle_member place where place.circle_id = ${thread}.circle_id
           and place.person_id = ${thread}.teller_id and place.removed_at is null)
  and ${isOpenBetween({ circle: `${thread}.circle_id`, viewer: `${thread}.teller_id`, other: `${thread}.asked_by` })}
  and exists (select 1 from turn question join safety_check looked on looked.turn_id = question.id
               where question.thread_id = ${thread}.id and question.kind = 'question'
                 and looked.status in ('fine'${isSent ? `, 'checking', 'waiting', 'too_long'` : ''}))
  and ${hasAWayIn(thread)})`

/** Whether they told it already, as far as this viewer may know. */
const isTold = (thread: string, viewer: Viewer) => `exists (
  select 1 from turn join thread on thread.id = turn.thread_id
   where thread.id = ${thread}.id and turn.kind = 'story' and ${mayHear(viewer)})`

/** Everybody asked instead of the one in `thread`, one after the other, as SQL. */
const LATER = `with recursive later as (
  select one.id, one.circle_id, one.asked_by, one.teller_id, 1 as step from thread one where one.instead_of = thread.id
  union all
  select one.id, one.circle_id, one.asked_by, one.teller_id, later.step + 1
    from thread one join later on one.instead_of = later.id)`

/**
 * Whether a question waits for somebody else by now, as SQL over `thread`. While nobody who was asked instead can
 * answer, the first is waited for again. Only the first, whoever asked and whoever was asked instead notice any of it.
 */
export const isWithSomebodyElse = (viewer: Viewer) => `exists (
  ${LATER} select 1 from later
   where (${isTalking(viewer)} or later.teller_id = ${viewer}) and (${isTold('later', viewer)} or ${reaches('later')}))`

/** Whether somebody who was asked instead can't answer, as SQL over `thread`. Then nobody waits for them. */
export const isInVain = `(thread.instead_of is not null and not ${reaches('thread')})`

/** The last one asked instead, as SQL over `thread`, and whether somebody else may still be asked. */
export const lastAsked = (viewer: Viewer) => `(
  ${LATER} select json_build_object('threadId', later.id, 'tellerId', later.teller_id,
                                    'isBusy', ${isTold('later', viewer)} or ${reaches('later', true)})
    from later order by later.step desc limit 1)`
