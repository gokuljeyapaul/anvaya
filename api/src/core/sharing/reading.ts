import type { CircleId, Named, PersonId, Sharing } from '@anvaya/shared'
import { isFine, nameFor } from '../../access/safe'
import { maySeeThing } from '../../access/seeing-memories'
import { isOpenIn } from '../../access/seeing-posts'
import type { DatabasePort } from '../../integrations/ports'
import { isoTime } from '../time'
import { AFTER_THE_WAIT } from './waiting'
import type { Shared, Wait } from './waiting'

/** So it can't be changed or deleted halfway through. */
export async function hold(tx: DatabasePort, { kind, id }: Shared): Promise<boolean> {
  return (await tx.query(`select 1 from ${kind} where id = $1 for update`, [id])).length > 0
}

/** How often a yes to this circle counted already, and which words it would be for now. */
export async function readBefore(on: DatabasePort, { kind, id, circleId }: Shared & { circleId: CircleId }) {
  const [before] = await on.query<{ times: number; words: string }>(
    `select cardinality(array_positions(shared_before, $2::uuid)) as times,
            ${kind === 'post' ? 'changes' : 'changed_at'}::text as words from ${kind} where id = $1`,
    [id, circleId],
  )
  return before
}

/** Until when it can still be stopped, and where, as SQL. Null for anybody but its author, and when it waits nowhere. */
export const waitsOf = (kind: Shared['kind'], isTheirs: string) => `(
  select json_agg(json_build_object('circleId', circle_id, 'opensAt', ${isoTime('shared_at')}) order by shared_at, circle_id)
    from ${kind}_circle waiting where ${kind}_id = ${kind}.id and not ${isOpenIn('waiting')} and ${isTheirs})`

/** What its owner put in a memory and can't see any more is there for nobody, so it doesn't count. */
const FOR_CHILD = `exists (
  select 1 from memory join memory_thing on memory_thing.memory_id = memory.id
    left join post on post.id = memory_thing.post_id
    left join turn on turn.id = memory_thing.turn_id
    left join thread on thread.id = turn.thread_id
    left join letter on letter.id = memory_thing.letter_id
   where memory.id = $1 and coalesce(post.child_id, letter.child_id, turn.child_id) is not null
     and ${maySeeThing('memory.owner_id', '$2')})`

export async function isForChild(db: DatabasePort, { kind, id }: Shared, now: Date): Promise<boolean> {
  const [found] =
    kind === 'post'
      ? await db.query<{ is: boolean }>('select child_id is not null as is from post where id = $1', [id])
      : await db.query<{ is: boolean }>(`select ${FOR_CHILD} as is`, [id, now.toISOString()])
  return found?.is ?? false
}

/**
 * Whether anybody else can see it already. It doesn't ask who blocked its author: whether it waits would tell them.
 */
async function isSeen(db: DatabasePort, { kind, id }: Shared, author: PersonId): Promise<boolean> {
  const others = await db.query(
    `select 1 from ${kind}_circle shared
       join circle_member other on other.circle_id = shared.circle_id and other.removed_at is null
       join person on person.id = other.person_id
      where shared.${kind}_id = $1 and other.person_id <> $2 and person.login_id is not null
        and ${isOpenIn('shared')} and ${isFine({ kind, id: '$1' })} limit 1`,
    [id, author],
  )
  return others.length > 0
}

/** Null for a circle they aren't in. */
export async function readSharing(
  db: DatabasePort,
  { shareWaitMinutes }: Pick<Wait, 'shareWaitMinutes'>,
  author: PersonId,
  { circleId, ...thing }: Shared & { circleId: CircleId },
  now: Date,
): Promise<Omit<Sharing, 'mark'> | null> {
  const members = await db.query<Named>(
    `select person.id as "personId", ${nameFor('person', '$2')} as name
       from circle_member member join person on person.id = member.person_id
      where member.circle_id = $1 and member.removed_at is null order by person.name, person.id`,
    [circleId, author],
  )
  if (!members.some(({ personId }) => personId === author)) return null
  const hasChild = await isForChild(db, thing, now)
  const wouldWait = shareWaitMinutes > 0 && (hasChild || !(await isSeen(db, thing, author)))
  const [shared] = await db.query<{ opensAt: string | null }>(
    `select case when shared_at > now() then ${isoTime('shared_at')} end as "opensAt"
       from ${thing.kind}_circle where ${thing.kind}_id = $1 and circle_id = $2`,
    [thing.id, circleId],
  )
  const [later] = await db.query<{ at: string }>(`select ${isoTime(`(${AFTER_THE_WAIT('$1')})`)} as at`, [
    shareWaitMinutes,
  ])
  return {
    people: members.filter(({ personId }) => personId !== author),
    hasChild,
    isShared: shared !== undefined,
    opensAt: shared ? shared.opensAt : wouldWait && later ? later.at : null,
  }
}
