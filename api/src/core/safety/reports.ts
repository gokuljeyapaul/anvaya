import type { Input, Output, PersonId, Report, SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { Can } from '../../access/can'
import type { Counting } from '../../access/counting'
import type { DatabasePort } from '../../integrations/ports'
import { decidedByAdmin } from '../../access/decided'
import type { TellAdmins } from '../admins'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'
import { keepForThePolice } from './child-case'
import { createClosedFiles } from './closed-files'
import { isName, reasonToClose, sayItIsOfAChild, tellOfReports } from './closing'
import { closeName } from './opening'
import type { Opening } from './opening'
import { contentOf, holdThing, readThing } from './things'
import type { Thing } from './things'

export interface ReportsNeeds {
  db: DatabasePort
  linkSecret: string
  counting: Pick<Counting, 'within'>
  can: Can
  open: Opening
  tellAdmins: TellAdmins
  /** Tells an admin, if one has to hear of it. Nobody waits for that. */
  wake: () => void
  /** Looks at it again. Nobody waits for that. */
  look: (what: SafetyThing) => Promise<void>
  /** Nobody waits for that either. */
  settleEverywhere: () => void
}

const DAILY_MAX = 10
/** The later, the more serious. Whoever said something of the others can still say these. */
const SERIOUS: SafetyCategory[] = ['intimate', 'child_sexual']
const isMoreSerious = (one: SafetyCategory, other: SafetyCategory) => SERIOUS.indexOf(one) > SERIOUS.indexOf(other)
const REPORT = `report.id, json_build_object('kind', looked.kind, 'id', looked.thing_id) as what,
  ${isoTime('report.reported_at')} as "reportedAt"`
const FROM = 'from report join safety_check looked on looked.id = report.check_id'
const AT = microseconds('report.reported_at')

/** Nobody is told who reported something, and its author not even that anybody did. */
export function createReports(needs: ReportsNeeds) {
  const { db, linkSecret, counting, can, open, tellAdmins, wake, look, settleEverywhere } = needs
  async function mayReport(personId: PersonId, { kind, id }: SafetyThing): Promise<boolean> {
    const caller = { kind: 'member', personId } as const
    if (kind === 'post') return can(caller, 'see_post', { kind, id })
    if (kind === 'letter') return can(caller, 'see_letter', { kind, id })
    if (kind === 'memory') return can(caller, 'see_memory', { kind, id })
    if (kind === 'turn') return can(caller, 'hear', { kind, id })
    if (kind === 'circle') return can(caller, 'see_circle', { kind, id })
    return shareACircle(db, personId, id)
  }

  async function find(by: PersonId, { kind, id }: SafetyThing) {
    const [found] = await db.query<{ report: Report; category: SafetyCategory }>(
      `select (select to_json(told) from (select ${REPORT}) told) as report, report.category ${FROM}
        where looked.${kind}_id = $1 and report.by_id = $2`,
      [id, by],
    )
    return found ?? null
  }

  /** Closes it when that is enough. What an admin let through stays, but they hear that it is said to be about a child. */
  async function closeIfEnough(tx: DatabasePort, by: PersonId, held: Held, category: SafetyCategory): Promise<Closed> {
    const { id, thing, seen, shown } = held
    const sayingSo = await sayItIsOfAChild(tx, seen, shown)
    if (sayingSo > 0) await keepForThePolice(tx, seen)
    if ((await decidedByAdmin(tx, thing.id, shown)) === 'open') {
      if (category === 'child_sexual') await tellOfReports(tx, tellAdmins, seen, shown)
      return { again: false, kept: false }
    }
    if (sayingSo === 0) return { again: await closeForReports(tx, held), kept: false }
    const closed = createClosedFiles(tx)
    for (const { path } of seen.files) await closed.suspect({ path, thing: seen, by, isSaidByTwo: sayingSo > 1 })
    await tellOfReports(tx, tellAdmins, seen, shown)
    if (isName(thing)) return { again: await closeForReports(tx, held), kept: true }
    await tx.query(
      `update safety_check set status = 'for_admin', about = 'child_sexual', pending = null, closed_since = now()
        where id = $1`,
      [id],
    )
    return { again: false, kept: true }
  }

  /** True when it has to be looked at again. */
  async function closeForReports(tx: DatabasePort, held: Held): Promise<boolean> {
    const { status, thing, seen, shown } = held
    const why = await reasonToClose(tx, seen, shown)
    // What others see may be another name than the one that waits, and then only that one closes.
    if (why !== null && isName(thing)) await closeName(tx, thing)
    return why !== null && status === 'fine' && (await closeFor(tx, held, why))
  }

  async function closeFor(
    tx: DatabasePort,
    { id, thing, seen, shown }: Held,
    why: NonNullable<Awaited<ReturnType<typeof reasonToClose>>>,
  ): Promise<boolean> {
    const isLook = why === 'look'
    await tx.query(
      `update safety_check set status = $2, pending = $3::jsonb, attempts = 0, began_at = now(), next_try_at = now(),
              closed_since = case when status = 'fine' then now() else closed_since end
        where id = $1`,
      [id, isLook ? 'checking' : 'reported', isLook ? JSON.stringify(thing) : null],
    )
    if (!isLook) await tellOfReports(tx, tellAdmins, seen, shown)
    return isLook
  }

  function goOn(what: SafetyThing, { again, kept }: Closed): void {
    if (again) void look(what)
    if (kept) settleEverywhere()
  }

  const save = (by: PersonId, { what, category }: Input<'report'>) =>
    db.transaction(async (tx) => {
      const held = await holdCheck(tx, linkSecret, what)
      if (!held || held.author === by) return 'not_found'
      await tx.query(
        `insert into report (check_id, by_id, category, content, paths) values ($1, $2, $3, $4, $5)
         on conflict (check_id, by_id) do update
           set category = case when ${rankOf('excluded')} > ${rankOf('report')} then excluded.category else report.category end,
               content = excluded.content, paths = excluded.paths, reported_at = now()
           where report.content <> excluded.content or ${rankOf('excluded')} > ${rankOf('report')}`,
        [held.id, by, category, held.shown, held.seen.files.map(({ path }) => path)],
      )
      return closeIfEnough(tx, by, held, category)
    })

  return {
    /**
     * Only what reached them. It is hidden from them at once. A name that is new since then can be reported anew, and
     * anything as something more serious.
     */
    async report(by: PersonId, input: Input<'report'>): Promise<Report | 'not_found' | 'too_many_tries'> {
      const before = await find(by, input.what)
      const isMore = before !== null && isMoreSerious(input.category, before.category)
      if (before && !isMore && !isName(input.what)) return before.report
      if (!isMore && !(await mayReport(by, input.what))) return 'not_found'
      const limit = { kind: 'report', of: by, most: DAILY_MAX }
      const saved = await counting.within(
        [limit],
        () => save(by, input),
        (outcome) => outcome !== 'not_found',
      )
      if (typeof saved === 'string') return saved
      goOn(input.what, saved)
      wake()
      const after = await find(by, input.what)
      return after ? after.report : 'not_found'
    },

    /** The last one first. Null when `before` is no place in the list. */
    async of(by: PersonId, { before, limit }: Input<'seeReports'>): Promise<Output<'seeReports'> | null> {
      const from = placeIn(before)
      if (from === undefined) return null
      const rows = await db.query<Report & Place>(
        `select ${REPORT}, ${AT}::text as at ${FROM}
          where report.by_id = $1 and ($2::bigint is null or (${AT}, report.id) < ($2::bigint, $3::uuid))
          order by ${AT} desc, report.id desc limit $4`,
        [by, from?.at ?? null, from?.id ?? null, limit + 1],
      )
      const { shown, next } = pageFrom(rows, limit)
      return { items: shown, next }
    },

    /** False when there is no such report of theirs. What only reports had closed opens again, but never `for_admin`. */
    async takeBack(by: PersonId, { reportId }: Input<'takeBackReport'>): Promise<boolean> {
      const taken = await db.transaction(async (tx) => {
        const [report] = await tx.query<SafetyThing>(
          `select looked.kind, looked.thing_id as id ${FROM} where report.id = $1 and report.by_id = $2`,
          [reportId, by],
        )
        const held = report && (await holdCheck(tx, linkSecret, report))
        if (!held) return null
        const [gone] = await tx.query<{ content: string }>('delete from report where id = $1 returning content', [
          reportId,
        ])
        if (!gone) return null
        // Others could see what was reported, so a second look at it needn't be waited for.
        const isSecondLook = ['checking', 'waiting'].includes(held.status) && gone.content === held.content
        if (held.status !== 'reported' && !isSecondLook) return { again: null }
        const why = await reasonToClose(tx, held.thing, held.content)
        if (why === 'look') return { again: (await closeFor(tx, held, why)) ? report : null }
        if (why !== null) return { again: null }
        await tx.query(`update safety_check set status = 'fine', pending = null where id = $1`, [held.id])
        await open(tx, report, held.id)
        return { again: null }
      })
      if (taken?.again) void look(taken.again)
      return taken !== null
    },
  }
}

/** As SQL. */
const rankOf = (row: 'report' | 'excluded') =>
  `coalesce(array_position(array['${SERIOUS.join("', '")}'], ${row}.category), 0)`

interface Closed {
  /** Whether it has to be looked at again. */
  again: boolean
  /** What is kept for the police, and mustn't come back before it was looked at strictly. */
  kept: boolean
}

interface Held {
  id: string
  status: string
  author: PersonId | null
  /** What was put there last, and what others see now. They differ while a new name waits. */
  thing: Thing
  seen: Thing
  /** What was looked at, and what others see now. */
  content: string
  shown: string
}

/**
 * Holds a thing and its check. What was here before has no fingerprint, or no check at all. It gets one now, so the next
 * report is about the same.
 */
export async function holdCheck(tx: DatabasePort, linkSecret: string, what: SafetyThing): Promise<Held | null> {
  await holdThing(tx, what)
  const thing = await readThing(tx, what)
  const seen = await readThing(tx, what, 'shown')
  if (!thing || !seen) return null
  const author = what.kind === 'person' ? what.id : thing.author
  await tx.query(
    `insert into safety_check (${what.kind}_id, author_id, content, status, opened_at) values ($1, $2, $3, 'fine', now())
     on conflict (${what.kind}_id) do update set content = excluded.content where safety_check.content = ''`,
    [what.id, author, await contentOf(linkSecret, thing)],
  )
  const [check] = await tx.query<Pick<Held, 'id' | 'status' | 'author' | 'content'>>(
    `select id, status, author_id as author, content from safety_check where ${what.kind}_id = $1 for update`,
    [what.id],
  )
  if (!check) return null
  const { author: by } = check
  return {
    ...check,
    thing: { ...thing, author: by },
    seen: { ...seen, author: by },
    shown: await contentOf(linkSecret, seen),
  }
}

/** Both are in it now. Nobody shares one with themselves. */
export async function shareACircle(db: DatabasePort, one: PersonId, other: string): Promise<boolean> {
  const shared = await db.query(
    `select 1 from circle_member mine join circle_member theirs on theirs.circle_id = mine.circle_id
      where mine.person_id = $1 and theirs.person_id = $2 and mine.person_id <> theirs.person_id
        and mine.removed_at is null and theirs.removed_at is null limit 1`,
    [one, other],
  )
  return shared.length > 0
}
