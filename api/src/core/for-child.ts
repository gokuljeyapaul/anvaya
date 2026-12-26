import type { Check, ForChild, TextFrom, Wait } from '@anvaya/shared'
import { isParent, isUnanswered, mayReadNameOnTurn } from '../access/children-here'

const IS_NAMED = {
  post: () => 'true',
  letter: (viewer: ForViewer) => `(letter.from_id = ${viewer}
    or not (letter.is_nameless or ${isUnanswered('letter.child_id', 'letter.circle_id')}))`,
  turn: (viewer: ForViewer) => mayReadNameOnTurn(viewer),
}
type ForViewer = `$${number}` | 'null'

/**
 * SQL for whom a post, a letter or a question was made for. The nickname is read from the profile each time, so it is kept
 * nowhere else. Only the child's own parents get the id. Null when it is for no child, the profile has gone, or the child
 * is no longer allowed where this was shared.
 */
export const forChild = (table: 'post' | 'letter' | 'turn', viewer: ForViewer) => `(
  select json_strip_nulls(json_build_object(
           'name', child.name, 'childId', case when ${isParent('child.id', viewer)} then child.id end))
    from child where child.id = ${table}.child_id and ${IS_NAMED[table](viewer)})`

interface Maybe {
  forChild: ForChild | null
  textFrom?: TextFrom | null
  check?: Check | null
  waits?: Wait[] | null
  opensAt?: string | null
  isKeptBack?: true | null
}
/** As the database gives it. The contract leaves out what isn't there. */
export type Found<Thing> = Omit<Thing, keyof Maybe> & Maybe

export function leaveOutNulls<Row extends Maybe>({ forChild: child, textFrom, opensAt, isKeptBack, ...row }: Row) {
  return {
    ...leaveOutCheck(row),
    ...(opensAt && { opensAt }),
    ...(isKeptBack && { isKeptBack }),
    ...(child && { forChild: child }),
    ...(textFrom && { textFrom }),
  }
}

/** The same, when only these may be missing. */
export type Unchecked<Thing> = Omit<Thing, 'check' | 'waits'> & Pick<Maybe, 'check' | 'waits'>

export function leaveOutCheck<Row extends Pick<Maybe, 'check' | 'waits'>>({ check, waits, ...rest }: Row) {
  return { ...rest, ...(check && { check }), ...(waits && { waits }) }
}
