import type { Check, ForChild, TextFrom } from '@anvaya/shared'

/**
 * SQL for whom a post, a letter or a question was made for. The nickname is read from the profile each time, so it is kept nowhere
 * else. Only the child's own adult gets the id. Null when it is for no child, or the profile has gone.
 */
export const forChild = (table: 'post' | 'letter' | 'turn', viewer: `$${number}` | 'null') => `(
  select json_strip_nulls(json_build_object(
           'name', child.name, 'childId', case when child.guardian_id = ${viewer} then child.id end))
    from child where child.id = ${table}.child_id)`

interface Maybe {
  forChild: ForChild | null
  textFrom?: TextFrom | null
  check?: Check | null
}
/** As the database gives it. The contract leaves out what isn't there. */
export type Found<Thing> = Omit<Thing, keyof Maybe> & Maybe

export function leaveOutNulls<Row extends Maybe>({ forChild: child, textFrom, ...row }: Row) {
  return { ...leaveOutCheck(row), ...(child && { forChild: child }), ...(textFrom && { textFrom }) }
}

/** The same, when only this may be missing. */
export type Unchecked<Thing> = Omit<Thing, 'check'> & { check?: Check | null }

export function leaveOutCheck<Row extends { check?: Check | null }>({ check, ...rest }: Row) {
  return { ...rest, ...(check && { check }) }
}
