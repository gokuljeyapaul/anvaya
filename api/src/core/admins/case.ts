import type { AdminCase, PersonId, SafetyCategory } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Which } from '../safety'
import { isoTime } from '../time'

/** A case as the code needs it. None of this but its id is ever part of an answer. */
export interface Case {
  id: string
  what: Which
  content: string
  authorId: PersonId | null
  circleIds: string[]
  why: AdminCase['why']
  about: SafetyCategory | null
  childCaseId: string | null
  /** They made it, or reported it at any time. */
  isInvolved: boolean
  inTheirCircle: boolean
}

export type NoCase = 'not_found' | 'not_yours_to_decide'

/** Also of a name that they typed for somebody else. */
const isBy = (admin: string) => `(coalesce(admin_case.author_id = ${admin}, false) or exists (
  select 1 from safety_check mine where mine.thing_id = admin_case.thing_id and mine.author_id = ${admin}))`
/** As SQL: nobody hears that something of theirs was reported, and an admin is somebody too. */
export const isKeptFrom = (admin: string) => `(admin_case.why in ('reported', 'child') and ${isBy(admin)})`

const IS_INVOLVED = `(${isBy('$1')} or $1 = any(admin_case.reported_by) or exists (
  select 1 from report join safety_check looked on looked.id = report.check_id
   where looked.thing_id = admin_case.thing_id and report.by_id = $1))`
/** Also where they were, because a circle that is closed has nobody in it. */
const IN_THEIR_CIRCLE = `exists (
  select 1 from circle_member where person_id = $1 and circle_id = any(admin_case.circle_ids))`
const HELD_BEFORE = `(select count(*)::int from safety_check other
  where other.author_id = admin_case.author_id and other.thing_id <> admin_case.thing_id
    and other.status not in ('checking', 'waiting', 'too_long', 'fine'))`

/** Everything an admin reads in a list, as SQL. Expects their id as $1. */
export const SHOWN = `admin_case.id, admin_case.kind, why, about, reasons, ${isoTime('opened_at')} as "openedAt", decision,
  ${HELD_BEFORE} as "heldBefore", not ${IS_INVOLVED} as "mayDecide", ${IN_THEIR_CIRCLE} as "inYourCircle",
  coalesce((select json_agg(json_build_object('of', of, 'state', state) order by of)
              from admin_closure where case_id = admin_case.id), '[]') as closures`

/** As SQL: nobody has decided, and it is still closed as it was. A child case waits whatever became of the thing. */
export const WAITS = `(not ${isKeptFrom('$1')} and decision = 'waiting' and (why = 'child' or exists (
  select 1 from safety_check looked where looked.thing_id = admin_case.thing_id
     and looked.content = admin_case.content and looked.status not in ('checking', 'waiting', 'too_long', 'fine'))))`

export async function findCase(db: DatabasePort, admin: PersonId, caseId: string): Promise<Case | null> {
  const [found] = await db.query<Case>(
    `select id, json_build_object('kind', kind, 'id', thing_id) as what, content, author_id as "authorId", circle_ids as "circleIds", why, about,
            child_case_id as "childCaseId", ${IS_INVOLVED} as "isInvolved", ${IN_THEIR_CIRCLE} as "inTheirCircle"
       from admin_case where id = $2 and not ${isKeptFrom('$1')}`,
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
