import type { Child, ChildId, CircleId, Named, PersonId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { together } from './together'

/** With `child_not_allowed`: a circle where not every parent has said yes to this child. */
export interface NotAllowedIn {
  circleId: CircleId
  /** Then `allowChild` says it. Say before that everybody there will see the nickname. */
  needsMyYes: boolean
  /** Others whose yes is missing. We don't know why, so never say that they said no. */
  waitsFor: Named[]
}

/** For whom it is, when it is for one of their children. */
export interface ForOne {
  /** Those they look after. Empty when there are none, and then there is nothing to choose. */
  children: Child[]
  /**
   * Who hears or sees it learns the nickname, and it waits ten minutes before it opens. Say both beside the button.
   */
  forChild: ChildId | null
  notAllowed: NotAllowedIn[]
}

/** `childId`: they came from the page of this child. It is never left out silently. */
export async function childrenFor(call: Call, childId: string | undefined): Promise<Result<ForOne>> {
  const seen = await call('seeChildren', {})
  const nobody = { forChild: null, notAllowed: [] }
  if (childId === undefined) return { ok: true, data: { children: seen.ok ? seen.data.items : [], ...nobody } }
  if (!seen.ok) return seen
  const { items: children } = seen.data
  const child = children.find(({ id }) => id === childId)
  return child ? { ok: true, data: { ...nobody, children, forChild: child.id } } : { ok: false, error: 'not_found' }
}

export const asForChild = (forChild: ChildId | null) => (forChild === null ? {} : { forChildId: forChild })

/** Of these circles, those where the child isn't allowed. */
export async function whereNotAllowed(
  call: Call,
  { childId, me }: { childId: ChildId; me: PersonId },
  circleIds: CircleId[],
): Promise<NotAllowedIn[]> {
  const all = await together(call('seeChildCircles', { childId }), call('seeParents', { childId }))
  // Their own yes can be said twice, so then that is all we ask for.
  if (!all.ok) return circleIds.map((circleId) => ({ circleId, needsMyYes: true, waitsFor: [] }))
  const [{ items: places }, { items: parents }] = all.data
  const others = parents.filter(({ personId, hasAgreed }) => hasAgreed && personId !== me)
  return circleIds.flatMap((circleId) => {
    const place = places.find((one) => one.circleId === circleId)
    if (place?.isAllowed) return []
    const waitsFor = place ? place.waitsFor.filter(({ personId }) => personId !== me) : others
    return [
      { circleId, needsMyYes: !place?.saidYes, waitsFor: waitsFor.map(({ personId, name }) => ({ personId, name })) },
    ]
  })
}

/** Their own yes, to each of these that waits for it. Null when none does. */
export async function sayYesTo(call: Call, childId: ChildId, places: NotAllowedIn[]): Promise<Result<unknown> | null> {
  const mine = places.filter(({ needsMyYes }) => needsMyYes)
  if (mine.length === 0) return null
  const said = await Promise.all(mine.map(({ circleId }) => call('allowChild', { childId, circleId })))
  return said.find(({ ok }) => !ok) ?? { ok: true, data: null }
}
