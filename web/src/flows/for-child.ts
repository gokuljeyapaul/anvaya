import type { Child, ChildId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'

/** For whom it is, when it is for one of their children. */
export interface ForOne {
  /** Those they look after. Empty when there are none, and then there is nothing to choose. */
  children: Child[]
  /**
   * Who hears or sees it learns the nickname, and it waits ten minutes before it opens. Say both beside the button.
   */
  forChild: ChildId | null
}

/** `childId`: they came from the page of this child. It is never left out silently. */
export async function childrenFor(call: Call, childId: string | undefined): Promise<Result<ForOne>> {
  const seen = await call('seeChildren', {})
  if (childId === undefined) return { ok: true, data: { children: seen.ok ? seen.data.items : [], forChild: null } }
  if (!seen.ok) return seen
  const { items: children } = seen.data
  const child = children.find(({ id }) => id === childId)
  return child ? { ok: true, data: { children, forChild: child.id } } : { ok: false, error: 'not_found' }
}

export const asForChild = (forChild: ChildId | null) => (forChild === null ? {} : { forChildId: forChild })
