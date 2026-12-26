import type { AdminClosure, Input, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { findCase, holdCase } from './case'
import type { Case, NoCase } from './case'
import { writeDown } from './records'

type Of = AdminClosure['of']

export interface ClosuresNeeds {
  db: DatabasePort
  admins: readonly string[]
}

/** Closing whoever made something, or wherever it was shared. Nothing is deleted, so it can always be undone but for good. */
export function createClosures({ db, admins }: ClosuresNeeds) {
  return {
    shut(admin: PersonId, { caseId, of, for: long }: Input<'shutDown'>): Promise<'shut' | NoCase> {
      return db.transaction(async (tx) => {
        const held = await holdAll(tx, admin, caseId)
        if (typeof held === 'string') return held
        if (held.isOpenAgain || !hasOne(held, of)) return 'not_found'
        // They couldn't come in to undo it, and nobody else could.
        if (of === 'account' && admins.some((id) => id === held.authorId)) return 'not_yours_to_decide'
        // Whom it is about can change with an order. Whoever was closed before has to be opened first.
        if (!(await writeClosure(tx, held, of))) return 'not_found'
        // From now on it stays when the thing goes, or nobody could open anything again.
        await tx.query('update admin_case set check_id = null where id = $1', [caseId])
        if (long === 'good') await askForGood(tx, admin, caseId, of)
        await (of === 'account' ? shutAccount(tx, held) : shutCircles(tx, held))
        await writeDown(tx, admin, 'shut', held, { of, forGood: long === 'good' })
        return 'shut'
      })
    },

    /** Only for now can be undone. What another case closed too stays closed. */
    openAgain(admin: PersonId, { caseId, of }: Input<'openAgain'>): Promise<'open' | NoCase> {
      return db.transaction(async (tx) => {
        const held = await holdAll(tx, admin, caseId)
        if (typeof held === 'string') return held
        const [undone] = await tx.query<{ personId: string | null }>(
          `delete from admin_closure where case_id = $1 and of = $2 and state <> 'for_good' returning person_id as "personId"`,
          [caseId, of],
        )
        if (!undone) return 'not_found'
        await (of === 'account' ? openAccount(tx, undone.personId) : openCircles(tx, held))
        await writeDown(tx, admin, 'opened_again', held, { of })
        return 'open'
      })
    },
  }

  /** The second of two different admins makes it so. Somebody who has stopped being one doesn't count. */
  async function askForGood(tx: DatabasePort, admin: PersonId, caseId: string, of: Of): Promise<void> {
    await tx.query(
      `update admin_closure set
              state = case when asked_by <> $3 and asked_by = any($4::uuid[]) then 'for_good' else 'waits_for_the_other_admin' end,
              asked_by = case when asked_by = any($4::uuid[]) then asked_by else $3 end
        where case_id = $1 and of = $2 and state <> 'for_good'`,
      [caseId, of, admin, admins],
    )
  }
}

/** The name of a person belongs to no circle in particular. */
const hasOne = ({ authorId, circleIds, what }: Case, of: Of) =>
  of === 'account' ? authorId !== null : what.kind !== 'person' && circleIds.length > 0

/**
 * The case comes last, as when somebody decides. Two cases can be about the same account, and neither may leave opening
 * it to the other.
 */
async function holdAll(tx: DatabasePort, admin: PersonId, caseId: string): Promise<Case | NoCase> {
  const found = await findCase(tx, admin, caseId)
  if (!found) return 'not_found'
  await tx.query('select 1 from circle where id = any($1::uuid[]) order by id for no key update', [found.circleIds])
  await tx.query(
    `select 1 from person where id = $1 or id in (select person_id from admin_closure where case_id = $2)
      order by id for no key update`,
    [found.authorId, caseId],
  )
  return holdCase(tx, admin, caseId)
}

/** False when the same case has closed somebody else. */
async function writeClosure(tx: DatabasePort, { id, authorId }: Case, of: Of): Promise<boolean> {
  const written = await tx.query(
    `insert into admin_closure (case_id, of, person_id) values ($1, $2, $3)
     on conflict (case_id, of) do update set person_id = excluded.person_id
       where admin_closure.person_id is not distinct from excluded.person_id returning 1`,
    [id, of, of === 'account' ? authorId : null],
  )
  return written.length > 0
}

const shutAccount = (tx: DatabasePort, { authorId }: Case) =>
  tx.query('update person set shut_at = coalesce(shut_at, now()) where id = $1', [authorId])

/** Everybody is taken out. Every rule about who may see what asks for that, so none has to know of this. */
async function shutCircles(tx: DatabasePort, { circleIds }: Case): Promise<void> {
  await tx.query('update circle set shut_at = now() where id = any($1::uuid[]) and shut_at is null', [circleIds])
  await tx.query(
    `update circle_member set removed_at = shut_at from circle
      where circle.id = circle_id and circle_id = any($1::uuid[]) and removed_at is null`,
    [circleIds],
  )
}

const openAccount = (tx: DatabasePort, personId: string | null) =>
  tx.query(
    `update person set shut_at = null where id = $1 and not exists (
       select 1 from admin_closure where person_id = $1)`,
    [personId],
  )

/** Whoever left before, or has closed their account since, stays out. */
async function openCircles(tx: DatabasePort, { circleIds }: Case): Promise<void> {
  const opened = `circle.id = any($1::uuid[]) and not exists (
    select 1 from admin_closure join admin_case on admin_case.id = case_id
     where of = 'circle' and circle.id = any(admin_case.circle_ids))`
  await tx.query(
    `update circle_member set removed_at = null from circle, person
      where circle.id = circle_id and person.id = person_id and person.name is not null
        and removed_at = circle.shut_at and ${opened}`,
    [circleIds],
  )
  await tx.query(`update circle set shut_at = null where ${opened}`, [circleIds])
}
