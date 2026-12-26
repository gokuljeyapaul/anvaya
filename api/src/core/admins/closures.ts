import type { AdminClosure, Input, PersonId } from '@anvaya/shared'
import { noteChange } from '../../access/way-in-changes'
import { peopleIn, startAnew, tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import type { Lines } from '../changes'
import { goOnWaiting, holdWaitsOf, pauseWaits } from '../sharing'
import { stopLinksOf } from '../stories'
import { findCase, holdCase } from './case'
import type { Case, NoCase } from './case'
import { writeDown } from './records'
import { signOutEverywhere } from './signing-out'
import type { SigningOutNeeds } from './signing-out'

type Of = AdminClosure['of']

export interface ClosuresNeeds extends SigningOutNeeds {
  report: (error: unknown) => void
  admins: readonly string[]
  /** For how long something waits before others see it. */
  shareWaitMinutes: number
  /** Ends their live lines. Never fails. */
  hangUp: Lines['hangUp']
}

/** Closing whoever made something, or wherever it was shared. Nothing is deleted, so it can always be undone but for good. */
export function createClosures(needs: ClosuresNeeds) {
  const { db, admins, shareWaitMinutes, hangUp, report } = needs
  return {
    /** When their sessions can't be ended now, it is closed all the same, and they are ended before it opens again. */
    async shut(admin: PersonId, { caseId, of, for: long, reason }: Input<'shutDown'>): Promise<'shut' | NoCase> {
      const shut = await db.transaction<Pick<Case, 'authorId'> | NoCase>(async (tx) => {
        const { held, waits } = await holdAll(tx, admin, caseId)
        if (typeof held === 'string') return held
        if (held.isOpenAgain || !hasOne(held, of)) return 'not_found'
        // They couldn't come in to undo it, and nobody else could.
        if (of === 'account' && admins.some((id) => id === held.authorId)) return 'not_yours_to_decide'
        // Whom it is about can change with an order. Whoever was closed before has to be opened first.
        if (!(await writeClosure(tx, held, of))) return 'not_found'
        // From now on it stays when the thing goes, or nobody could open anything again.
        await tx.query('update admin_case set check_id = null where id = $1', [caseId])
        if (long === 'good') await askForGood(tx, admin, caseId, of)
        await (of === 'account' ? shutAccount(tx, held, waits) : shutCircles(tx, held))
        await writeDown(tx, admin, 'shut', held, { of, forGood: long === 'good', reason: reason ?? null })
        return held
      })
      if (typeof shut === 'string') return shut
      if (of === 'account' && shut.authorId) {
        // First, because it also works when whoever keeps the sessions can't be reached.
        await hangUp(shut.authorId, 'all')
        await signOutEverywhere(needs, shut.authorId).catch(report)
      }
      return 'shut'
    },

    /** Only for now can be undone. What another case closed too stays closed. */
    async openAgain(admin: PersonId, { caseId, of }: Input<'openAgain'>): Promise<'open' | NoCase> {
      // First, and nothing opens without it: while it is closed no new one can begin.
      if (of === 'account') await endWhatIsLeft(caseId)
      return db.transaction(async (tx) => {
        const { held, waits } = await holdAll(tx, admin, caseId)
        if (typeof held === 'string') return held
        const [undone] = await tx.query<{ personId: PersonId | null }>(
          `delete from admin_closure where case_id = $1 and of = $2 and state <> 'for_good' returning person_id as "personId"`,
          [caseId, of],
        )
        if (!undone) return 'not_found'
        await (of === 'account' ? openAccount(tx, undone.personId, waits) : openCircles(tx, held))
        await writeDown(tx, admin, 'opened_again', held, { of })
        return 'open'
      })
    },
  }

  async function endWhatIsLeft(caseId: string): Promise<void> {
    const [closed] = await db.query<{ id: PersonId }>(
      `select person_id as id from admin_closure
        where case_id = $1 and of = 'account' and state <> 'for_good' and person_id is not null`,
      [caseId],
    )
    if (closed) await signOutEverywhere(needs, closed.id)
  }

  async function openAccount(tx: DatabasePort, personId: PersonId | null, waits: Held['waits']): Promise<void> {
    const opened = await tx.query(
      `update person set shut_at = null, opened_again_at = now() where id = $1 and shut_at is not null and not exists (
         select 1 from admin_closure where person_id = $1) returning 1`,
      [personId],
    )
    if (personId === null || opened.length === 0) return
    await goOnWaiting(tx, waits.get(personId) ?? [], shareWaitMinutes)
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
 * it to the other. `waits` is what the people in it have shared that nobody else can see yet.
 */
async function holdAll(tx: DatabasePort, admin: PersonId, caseId: string): Promise<Held> {
  const found = await findCase(tx, admin, caseId)
  if (!found) return { held: 'not_found', waits: new Map() }
  await tx.query('select 1 from circle where id = any($1::uuid[]) order by id for no key update', [found.circleIds])
  const people = await tx.query<{ id: PersonId }>(
    `select id from person where id = $1 or id in (select person_id from admin_closure where case_id = $2)
      order by id for no key update`,
    [found.authorId, caseId],
  )
  const waits: Held['waits'] = new Map()
  for (const { id } of people) waits.set(id, await holdWaitsOf(tx, id))
  return { held: await holdCase(tx, admin, caseId), waits }
}

interface Held {
  held: Case | NoCase
  waits: Map<PersonId, Awaited<ReturnType<typeof holdWaitsOf>>>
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

/** What they shared stays, but nothing new comes from them, and nobody holds a link that they gave or got. */
async function shutAccount(tx: DatabasePort, { authorId }: Case, waits: Held['waits']): Promise<void> {
  if (authorId === null) return
  await tx.query('update person set shut_at = coalesce(shut_at, now()) where id = $1', [authorId])
  // Whoever is just coming in is too late, and is no admin any more either.
  await noteChange(tx, authorId)
  await tx.query('delete from admin_session where person_id = $1', [authorId])
  await startAnew(tx, [authorId])
  await stopLinksOf(tx, authorId)
  await pauseWaits(tx, waits.get(authorId) ?? [])
}

/** Everybody is taken out. Every rule about who may see what asks for that, so none has to know of this. */
async function shutCircles(tx: DatabasePort, { circleIds }: Case): Promise<void> {
  await startAnew(tx, await peopleIn(tx, circleIds))
  await tx.query('update circle set shut_at = now() where id = any($1::uuid[]) and shut_at is null', [circleIds])
  await tx.query(
    `update circle_member set removed_at = shut_at from circle
      where circle.id = circle_id and circle_id = any($1::uuid[]) and removed_at is null`,
    [circleIds],
  )
}

/** Whoever left before, or has closed their account since, stays out. */
async function openCircles(tx: DatabasePort, { circleIds }: Case): Promise<void> {
  const opened = `circle.id = any($1::uuid[]) and not exists (
    select 1 from admin_closure join admin_case on admin_case.id = case_id
     where of = 'circle' and circle.id = any(admin_case.circle_ids))`
  const back = await tx.query<{ id: PersonId }>(
    `update circle_member set removed_at = null from circle, person
      where circle.id = circle_id and person.id = person_id and person.name is not null
        and removed_at = circle.shut_at and ${opened}
      returning person_id as id`,
    [circleIds],
  )
  await tx.query(`update circle set shut_at = null where ${opened}`, [circleIds])
  await tellNew(
    tx,
    back.map(({ id }) => id),
  )
}
