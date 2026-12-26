import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { allowedCircles, IS_HEARD, isAllowedIn, KEEPS_PLACE } from '../../access/children-here'
import { peopleIn, peopleWhoSee, startAnew, tellNew } from '../../access/sight'
import type { Seen } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { endWithoutParents, takeBackYes } from './ending'

/** Nobody asked them, as SQL over `guardian`: they made the profile, or the one who did has gone. */
const IS_MAKER = 'asked_by is null and agreed_at is not null'

interface Going {
  person: PersonId
  now: Date
}

const MADE = [
  ['post', 'author_id'],
  ['letter', 'from_id'],
  ['turn', 'author_id'],
] as const

/** What was made for these children, wherever that stands. With `by`, only what this parent has made. */
async function madeFor(tx: DatabasePort, children: ChildId[], by: PersonId | null = null): Promise<Seen[]> {
  return tx.query<Seen>(
    MADE.map(
      ([table, author]) =>
        `select '${table}' as kind, id from ${table} where child_id = any($1::uuid[]) and ($2::uuid is null or ${author} = $2)`,
    ).join(' union all '),
    [children, by],
  )
}

/**
 * Who hears of another nickname: the parents, and whoever has it on something that was made for the child. To everybody
 * else where the child is allowed it would only say that something about the child has happened. They read it the next time
 * they look.
 */
export const whoHearsOfName = async (tx: DatabasePort, child: ChildId): Promise<PersonId[]> => [
  ...(await whoLooksAfter(tx, [child])),
  ...(await peopleWhoSee(tx, await madeFor(tx, [child]))),
]

/** The nickname goes from everything that was made for the child, so the screens of whoever saw it there start anew. */
export async function forgetChildren(tx: DatabasePort, which: { id: ChildId }[]): Promise<void> {
  const ids = which.map(({ id }) => id)
  if (ids.length === 0) return
  const made = await madeFor(tx, ids)
  const named = await whoReadsNames(tx, ids)
  await tx.query('delete from child where id = any($1::uuid[])', [ids])
  // Only now, so that nothing opens with the nickname after we looked.
  await startAnew(tx, [...named, ...(await peopleWhoSee(tx, made))])
}

/**
 * One parent goes, by themselves or with their account, and the other stays. What the one who goes had posted stays
 * theirs, without the nickname, and their shelf goes. The child must be held against any other change.
 */
export async function stepBackFrom(tx: DatabasePort, childId: ChildId, { person, now }: Going): Promise<void> {
  const made = await madeFor(tx, [childId], person)
  const named = await whoReadsNames(tx, [childId])
  for (const [table, author] of MADE) {
    await tx.query(`update ${table} set child_id = null where child_id = $1 and ${author} = $2`, [childId, person])
  }
  await startAnew(tx, [person, ...named, ...(await peopleWhoSee(tx, made))])
  await tx.query('delete from child_shelf where child_id = $1 and put_by = $2', [childId, person])
  // A phone that they handed over is signed out.
  await tx.query('update child_view set child_id = null where child_id = $1 and guardian_id = $2', [childId, person])
  const before = await allowedCircles(tx, childId)
  await tx.query('delete from guardian where child_id = $1 and person_id = $2', [childId, person])
  await tx.query(
    `update tag set of_child_id = null
      where of_child_id = $1 and person_id = $2 and not ${isAllowedIn('$1', 'tag.circle_id')}`,
    [childId, person],
  )
  await handOver(tx, childId)
  await endWithoutParents(tx, childId, now)
  // Theirs may have been the only yes that was missing.
  const opened = (await allowedCircles(tx, childId)).filter((id) => !before.includes(id))
  await tellNew(tx, await peopleIn(tx, opened))
}

/** The profile is the other one's now, and in its circle only while they are there. */
async function handOver(tx: DatabasePort, childId: ChildId): Promise<void> {
  await tx.query('update guardian set asked_by = null where child_id = $1 and agreed_at is not null', [childId])
  await tx.query(
    `update child set circle_id = null
      where id = $1 and not exists (
        select 1 from circle_member place join guardian on guardian.person_id = place.person_id
         where place.circle_id = child.circle_id and ${KEEPS_PLACE} and guardian.child_id = child.id
           and guardian.agreed_at is not null)`,
    [childId],
  )
}

/**
 * When whoever made a profile leaves its circle, is taken out, or stops being a core member. Nobody else has said that
 * they are the guardian, so nobody inherits the child, unless there is another parent.
 */
export async function forgetChildrenOf(tx: DatabasePort, circleId: CircleId, going: Going): Promise<void> {
  await forgetWhere(
    tx,
    going,
    `child.circle_id = $2 and child.id in (select child_id from guardian where person_id = $1 and ${IS_MAKER})`,
    [circleId],
  )
}

/** Once somebody is out of a circle, their yes to it goes with them. */
export async function takeChildrenAlong(tx: DatabasePort, circleId: CircleId, going: Going): Promise<void> {
  await forgetChildrenOf(tx, circleId, going)
  const theirs = await tx.query<{ id: ChildId }>(
    `select id from child where id in (select child_id from guardian where person_id = $1 and agreed_at is not null)
      order by id for update`,
    [going.person],
  )
  for (const { id: childId } of theirs) {
    await takeBackYes(tx, { childId, circleId, now: going.now }, going.person)
    await endWithoutParents(tx, childId, going.now)
  }
}

/** When a circle closes. What was made for a child of there may stand in another. */
export async function forgetChildrenIn(tx: DatabasePort, circleId: CircleId, now: Date): Promise<void> {
  const makers = await tx.query<{ person: PersonId }>(
    `select distinct person_id as person from guardian where ${IS_MAKER} and child_id in (select id from child where circle_id = $1)
      order by 1`,
    [circleId],
  )
  for (const { person } of makers) await forgetChildrenOf(tx, circleId, { person, now })
}

/** When they close their account. After that, none of their phones is signed in as anybody. */
export async function forgetEveryChildOf(tx: DatabasePort, going: Going): Promise<void> {
  await forgetWhere(
    tx,
    going,
    'child.id in (select child_id from guardian where person_id = $1 and agreed_at is not null)',
    [],
  )
  // Whatever they were only asked.
  await tx.query('delete from guardian where person_id = $1', [going.person])
  await tx.query('delete from child_view where guardian_id = $1', [going.person])
}

/** `$1` is whoever goes. */
async function forgetWhere(tx: DatabasePort, going: Going, which: string, more: string[]): Promise<void> {
  const theirs = await tx.query<{ id: ChildId }>(`select id from child where ${which} order by id for update`, [
    going.person,
    ...more,
  ])
  // Only once they are held: the other may just have stepped back.
  const shared = await tx.query<{ id: ChildId }>(
    `select distinct child_id as id from guardian where child_id = any($1::uuid[]) and person_id <> $2 and agreed_at is not null`,
    [theirs.map(({ id }) => id), going.person],
  )
  const staying = new Set(shared.map(({ id }) => id))
  await forgetChildren(
    tx,
    theirs.filter(({ id }) => !staying.has(id)),
  )
  for (const { id } of theirs) if (staying.has(id)) await stepBackFrom(tx, id, going)
}

/** The parents, and whoever was asked and heard of it. */
const whoLooksAfter = async (tx: DatabasePort, ids: ChildId[]): Promise<PersonId[]> => {
  const people = await tx.query<{ id: PersonId }>(
    `select person_id as id from guardian where child_id = any($1::uuid[]) and (agreed_at is not null or (${IS_HEARD}))`,
    [ids],
  )
  return people.map(({ id }) => id)
}

/** Whoever has the nickname in a list: the parents, and the circles where the child is allowed or has a tag. */
async function whoReadsNames(tx: DatabasePort, ids: ChildId[]): Promise<PersonId[]> {
  const readers = await tx.query<{ id: PersonId }>(
    `select member.person_id as id from circle_member member
       where member.removed_at is null and member.circle_id in (
         select circle_id from child_circle here
          where here.child_id = any($1::uuid[]) and ${isAllowedIn('here.child_id', 'here.circle_id')}
         union select circle_id from tag where of_child_id = any($1::uuid[]) and not is_suggestion)
     union select person_id from tag where of_child_id = any($1::uuid[]) and is_suggestion`,
    [ids],
  )
  return [...(await whoLooksAfter(tx, ids)), ...readers.map(({ id }) => id)]
}
