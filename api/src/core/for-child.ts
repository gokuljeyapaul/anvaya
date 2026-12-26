import type { Check, ForChild, TextFrom, Wait } from '@anvaya/shared'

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
  waits?: Wait[] | null
  opensAt?: string | null
}
/** As the database gives it. The contract leaves out what isn't there. */
export type Found<Thing> = Omit<Thing, keyof Maybe> & Maybe

export function leaveOutNulls<Row extends Maybe>({ forChild: child, textFrom, opensAt, ...row }: Row) {
  return {
    ...leaveOutCheck(row),
    ...(opensAt && { opensAt }),
    ...(child && { forChild: child }),
    ...(textFrom && { textFrom }),
  }
}

/** The same, when only these may be missing. */
export type Unchecked<Thing> = Omit<Thing, 'check' | 'waits'> & Pick<Maybe, 'check' | 'waits'>

export function leaveOutCheck<Row extends Pick<Maybe, 'check' | 'waits'>>({ check, waits, ...rest }: Row) {
  return { ...rest, ...(check && { check }), ...(waits && { waits }) }
}
