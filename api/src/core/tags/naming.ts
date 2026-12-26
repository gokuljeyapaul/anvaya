import type { ChildId, CircleId, NewTag, PersonId } from '@anvaya/shared'
import { isAllowedInAll, isParentOf, isWithoutChildren } from '../../access/children-here'
import { holdChild } from '../../access/own-child'
import type { DatabasePort } from '../../integrations/ports'

interface Naming {
  /** What somebody who is invited gets may be nothing. */
  tag: NewTag | undefined
  circleId: CircleId
  /** Whoever says it. */
  by: PersonId
  /** Whom it is about. Null for somebody who has yet to join. */
  about: PersonId | null
}

export type NotNamed = 'not_found' | 'invalid_request' | 'circle_without_children' | 'child_not_allowed_here'

/** Why a tag can't name that one. The circle must be held against any change to who is in it. */
export async function whyNotNamed(tx: DatabasePort, naming: Naming): Promise<NotNamed | null> {
  const { tag, circleId, about } = naming
  if (!tag || 'words' in tag || tag.of === null) return null
  const { kind, id } = tag.of
  if (kind === 'child') return whyNotChild(tx, id, naming)
  if (id === about) return 'invalid_request'
  return (await isIn(tx, id, circleId)) ? null : 'not_found'
}

async function whyNotChild(
  tx: DatabasePort,
  childId: ChildId,
  { circleId, by, about }: Naming,
): Promise<NotNamed | null> {
  if (!(await isParentOf(tx, by, childId))) return whyNotOthersChild(tx, { childId, circleId, by })
  if (await isWithoutChildren(tx, circleId)) return 'circle_without_children'
  if (!(await holdChild(tx, by, childId))) return 'not_found'
  // One's own child is one's own to tell of, but only for oneself.
  return by === about || (await isAllowedInAll(tx, childId, [circleId])) ? null : 'child_not_allowed_here'
}

/**
 * Where the child isn't allowed it is as if there were none, and as quickly: only then would somebody wait for whatever
 * is just happening to the child.
 */
async function whyNotOthersChild(
  tx: DatabasePort,
  { childId, circleId, by }: { childId: ChildId; circleId: CircleId; by: PersonId },
): Promise<'not_found' | null> {
  if (!(await isAllowedInAll(tx, childId, [circleId]))) return 'not_found'
  await holdChild(tx, by, childId)
  return (await isAllowedInAll(tx, childId, [circleId])) ? null : 'not_found'
}

async function isIn(tx: DatabasePort, personId: PersonId, circleId: CircleId): Promise<boolean> {
  const place = await tx.query(
    'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null for share',
    [circleId, personId],
  )
  return place.length > 0
}

/** As its columns: the words, or what and whose. */
export function partsOf(
  tag: NewTag,
): [words: string | null, what: string | null, person: string | null, child: string | null] {
  if ('words' in tag) return [tag.words, null, null, null]
  const named = (kind: 'member' | 'child') => (tag.of?.kind === kind ? tag.of.id : null)
  return [null, tag.what, named('member'), named('child')]
}
