import type { DatabasePort } from '../integrations/ports'
import type { CheckedKind } from './safe'

/** Since when others can see something that was found fine, as SQL. Null when it is in no circle. */
const FROM: Partial<Record<CheckedKind, string>> = {
  post: '(select min(shared_at) from post_circle where post_id = $1)',
  memory: '(select min(shared_at) from memory_circle where memory_id = $1)',
  letter: '(select opens_at from letter where id = $1)',
  turn: '(select coalesce(opens_at, now()) from turn where id = $1)',
}

/**
 * Writes down when others can see it for the first time, which may lie ahead: see `wasOpened`. After every change to a
 * wait, and once it was found fine. What nobody saw before it was stopped was never open.
 */
export async function noteWhenItOpens(
  tx: DatabasePort,
  { kind, id }: { kind: CheckedKind; id: string },
): Promise<void> {
  await tx.query(
    `with it as (select ${FROM[kind] ?? 'now()'} as opens)
     update safety_check set opened_at = case when it.opens is not null then greatest(it.opens, now()) end from it
      where ${kind}_id = $1 and status = 'fine' and (opened_at is null or opened_at > now())`,
    [id],
  )
}

/** For a check that is no longer fine, as SQL. Until it opens again, a moment that lay ahead counts for nothing. */
export const ONLY_IF_OPENED = `case when safety_check.opened_at <= now() then safety_check.opened_at end`
