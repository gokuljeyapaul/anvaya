import type { AdminCase, CircleId, PersonId, SafetyCategory } from '@anvaya/shared'
import { isOvertaken } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import type { Which } from '../safety'
import { isoTime } from '../time'

/** A case as the code needs it. None of this but its id is ever part of an answer. */
export interface Case {
  id: string
  what: Which
  content: string
  authorId: PersonId | null
  circleIds: CircleId[]
  why: AdminCase['why']
  version: number
  about: SafetyCategory | null
  childCaseId: string | null
  /** They reported it at any time. */
  isInvolved: boolean
  inTheirCircle: boolean
  /** Its author has shared it, and it isn't open again by itself. What is about a child or an order always is here. */
  isHere: boolean
  isOpenAgain: boolean
  /** There is a newer child case about the same thing, and that one answers this too. */
  isOvertaken: boolean
}

export type NoCase = 'not_found' | 'not_yours_to_decide'

/**
 * As SQL: an admin never sees a case about something of their own, whatever the reason. Else what is missing would tell
 * them that somebody reported it. Also of a name that they typed for somebody else.
 */
export const isTheirs = (admin: string) => `(coalesce(admin_case.author_id = ${admin}, false) or exists (
  select 1 from safety_check mine where mine.thing_id = admin_case.thing_id and mine.author_id = ${admin}))`

/** As SQL: the mark of every child that something was ever made for, also an answer or a side to what was asked for that child. */
export const childrenOf = (id: string) => `select unnest(was_for) from post where id = ${id}
  union select unnest(was_for) from letter where id = ${id}
  union select unnest(asked.was_for) from turn asked join thread on thread.id = asked.thread_id
         where gathering_id in (select gathering_id from thread
                                 where id = ${id} or id = (select thread_id from turn where id = ${id}))`

/** As SQL: whoever is a parent of one of them, or ever was. */
export const parentsOf = (children: string) => `select person_id from was_parent where child_mark in (${children})`

/** They reported it, whether or not they took that back, or it was ever made for a child who was ever theirs. */
const IS_INVOLVED = `($1 = any(admin_case.reported_by || admin_case.guardian_ids)
  or $1 in (${parentsOf(`select unnest(admin_case.child_marks) union ${childrenOf('admin_case.thing_id')}`)}) or exists (
  select 1 from safety_check looked where looked.thing_id = admin_case.thing_id and $1 = any(looked.reporters)))`
const IS_SHARED = `(admin_case.kind not in ('post', 'memory')
  or exists (select 1 from post_circle where post_id = admin_case.thing_id)
  or exists (select 1 from memory_circle where memory_id = admin_case.thing_id))`
const looksSo = (how: string) => `exists (select 1 from safety_check looked
  where looked.thing_id = admin_case.thing_id and looked.content = admin_case.content and ${how})`
const OUTLIVES = `why in ('child', 'order')`
/** Not because an admin let it through. */
const IS_OPEN_AGAIN = `(not ${OUTLIVES} and stands is distinct from 'open' and ${looksSo(`looked.status = 'fine'`)})`
const IS_HERE = `(${OUTLIVES} or (${IS_SHARED} and not ${IS_OPEN_AGAIN} and ${looksSo(`looked.status <> 'taken_back'`)}))`
const IS_CLOSED = looksSo(`looked.status not in ('checking', 'waiting', 'too_long', 'taken_back', 'fine')`)
/** Also where they were, because a circle that is closed has nobody in it. */
const IN_THEIR_CIRCLE = `exists (
  select 1 from circle_member where person_id = $1 and circle_id = any(admin_case.circle_ids))`
const HELD_BEFORE = `(select count(*)::int from safety_check other
  where other.author_id = admin_case.author_id and other.thing_id <> admin_case.thing_id
    and other.status not in ('checking', 'waiting', 'too_long', 'taken_back', 'fine'))`

/** Everything an admin reads in a list, as SQL. Expects their id as $1. */
export const SHOWN = `admin_case.id, admin_case.kind, why, about, reasons, ${isoTime('opened_at')} as "openedAt", decision, version,
  (decision = 'open' and ${IS_CLOSED}) as "stillClosed",
  ${HELD_BEFORE} as "heldBefore", not ${IS_INVOLVED} as "mayDecide", ${IN_THEIR_CIRCLE} as "inYourCircle",
  coalesce((select json_agg(json_build_object('of', of, 'state', state) order by of)
              from admin_closure where case_id = admin_case.id), '[]') as closures`

/** As SQL: nobody has decided, and it is still closed as it was. A child case waits whatever became of the thing. */
export const WAITS = `(not ${isTheirs('$1')} and not ${isOvertaken} and decision = 'waiting' and (why = 'child' or (${IS_CLOSED} and (why = 'order' or ${IS_SHARED}))))`

/** As SQL: an admin may still read it. What an account or a circle was closed for stays, so that it can be opened again. */
export const MAY_SEE = `(not ${isTheirs('$1')} and (${IS_HERE} or exists (select 1 from admin_closure where case_id = admin_case.id)))`

export async function findCase(db: DatabasePort, admin: PersonId, caseId: string): Promise<Case | null> {
  const [found] = await db.query<Case>(
    `select id, json_build_object('kind', kind, 'id', thing_id) as what, content, author_id as "authorId", circle_ids as "circleIds", why, about, version,
            child_case_id as "childCaseId", ${IS_INVOLVED} as "isInvolved", ${IN_THEIR_CIRCLE} as "inTheirCircle",
            ${IS_HERE} as "isHere", ${IS_OPEN_AGAIN} as "isOpenAgain", ${isOvertaken} as "isOvertaken"
       from admin_case where id = $2 and not ${isTheirs('$1')}`,
    [admin, caseId],
  )
  return found ?? null
}

/** Until the transaction ends, no other admin decides about it. */
export async function holdCase(tx: DatabasePort, admin: PersonId, caseId: string): Promise<Case | NoCase> {
  await tx.query('select 1 from admin_case where id = $1 for update', [caseId])
  const found = await findCase(tx, admin, caseId)
  if (!found) return 'not_found'
  return found.isInvolved ? 'not_yours_to_decide' : found
}
