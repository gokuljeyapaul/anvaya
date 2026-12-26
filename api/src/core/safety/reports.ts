import type { Input, Output, PersonId, Report, SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { Can } from '../../access/can'
import type { Counting } from '../../access/counting'
import { startAnew } from '../../access/sight'
import { readsWords } from '../../access/seeing-tags'
import { titleFor } from '../../access/title'
import { isName } from '../../access/names'
import type { DatabasePort } from '../../integrations/ports'
import { decidedByAdmin, closedForAdmins } from '../../access/decided'
import type { TellAdmins } from '../admins'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'
import { keepForThePolice } from './child-case'
import { createClosedFiles } from './closed-files'
import { reasonToClose, sayItIsOfAChild, tellOfReports } from './closing'
import { holdCheck, rememberWhoReported } from './held'
import type { Held } from './held'
import { closeName } from './opening'
import type { Opening } from './opening'
import { watched } from './watched'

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
  now: () => Date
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
  const { db, linkSecret, counting, can, open, tellAdmins, wake, look, settleEverywhere, now } = needs
  async function mayReport(personId: PersonId, { kind, id }: SafetyThing): Promise<boolean> {
    const caller = { kind: 'member', personId } as const
    if (kind === 'post') return can(caller, 'see_post', { kind, id })
    if (kind === 'letter') return can(caller, 'see_letter', { kind, id })
    if (kind === 'memory') return can(caller, 'see_memory', { kind, id })
    if (kind === 'turn') return can(caller, 'hear', { kind, id })
    if (kind === 'circle') return can(caller, 'see_circle', { kind, id })
    if (kind === 'thread') return (await can(caller, 'hear', { kind, id })) && readsTitle(db, personId, id)
    if (kind === 'tag') return readsWords(db, personId, id)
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

  /**
   * Closes it when that is enough. What an admin let through stays, unless somebody says that it is about a child. Each
   * person closes exactly that so only once: after an admin has looked, they are heard again, and it stays open.
   */
  async function closeIfEnough(tx: DatabasePort, by: PersonId, held: Held, category: SafetyCategory): Promise<Closed> {
    const { id, thing, seen, shown } = held
    const sayingSo = await sayItIsOfAChild(tx, seen, shown)
    if (sayingSo.length > 0) await keepForThePolice(tx, seen)
    const isOfAChild = category === 'child_sexual'
    if (await staysLetThrough(tx, held, by, isOfAChild)) return { again: false, kept: false }
    if (sayingSo.length === 0) return { again: await closeForReports(tx, held), kept: false }
    await suspectFiles(tx, held, isOfAChild ? [by] : sayingSo, sayingSo.length > 1)
    await (isOfAChild ? tellThatTheySay(tx, held, by) : tellOfReports(tx, tellAdmins, seen, shown))
    if (isName(thing)) return { again: await closeForReports(tx, held), kept: true }
    await tx.query(
      `update safety_check set status = 'for_admin', about = 'child_sexual', pending = null, closed_since = now()
        where id = $1`,
      [id],
    )
    return { again: false, kept: true }
  }

  async function staysLetThrough(tx: DatabasePort, held: Held, by: PersonId, isOfAChild: boolean): Promise<boolean> {
    if ((await decidedByAdmin(tx, held.thing.id, held.shown)) !== 'open') return false
    if (isOfAChild && !isName(held.thing) && (await closesAnew(tx, held, by))) return false
    if (isOfAChild) await tellThatTheySay(tx, held, by)
    // An admin's word stands against it, also once a word beside it was changed.
    await tx.query('update report set answered = true where check_id = $1 and by_id = $2', [held.id, by])
    return true
  }

  /** Because of who says so, whatever anybody else says about it. */
  async function suspectFiles(tx: DatabasePort, { seen }: Held, [by]: PersonId[], isSaidByTwo: boolean): Promise<void> {
    const paths = seen.files.map(({ path }) => path)
    if (by) await createClosedFiles(tx).suspect({ paths, thing: seen, by, isSaidByTwo })
  }

  /** They haven't said so of exactly this before. Then what an admin decided doesn't stand any more. */
  async function closesAnew(tx: DatabasePort, { thing, shown }: Held, by: PersonId): Promise<boolean> {
    const closed = await tx.query(
      `update admin_case set stands = null where thing_id = $1 and content = $2 and not $3 = any(said_child) returning 1`,
      [thing.id, shown, by],
    )
    return closed.length > 0
  }

  /** An admin always hears of it, whatever was decided before. */
  async function tellThatTheySay(tx: DatabasePort, { thing, seen, shown }: Held, by: PersonId): Promise<void> {
    await tellOfReports(tx, tellAdmins, seen, shown)
    const [told] = await tx.query<{ id: string; decision: string }>(
      `update admin_case set said_child = array_append(array_remove(said_child, $3), $3)
        where thing_id = $1 and content = $2 returning id, decision`,
      [thing.id, shown, by],
    )
    if (told && told.decision !== 'waiting') await tellAdmins.again(tx, told.id)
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

  /** What only reports had closed, once one was taken back. True when it has to be looked at first. */
  async function openAgain(tx: DatabasePort, what: SafetyThing, held: Held): Promise<boolean> {
    const why = await reasonToClose(tx, held.thing, held.content)
    if (why !== null && why !== 'look') return false
    if (why === 'look' || held.isBesideNew) return closeFor(tx, held, 'look')
    const closed = await closedForAdmins(tx, held.thing.id)
    await tx.query(`update safety_check set status = $2, pending = null where id = $1`, [held.id, closed ?? 'fine'])
    if (closed) return false
    await open(tx, what, held.id)
    return false
  }

  function goOn(what: SafetyThing, { again, kept }: Closed): void {
    if (again) void look(what)
    if (kept) settleEverywhere()
  }

  const save = (by: PersonId, { what, category }: Input<'report'>) =>
    db.transaction(async (tx) => {
      const held = await holdCheck(tx, linkSecret, what)
      if (!held || held.author === by) return 'not_found'
      // Its words are gone, and what was said of them is about nothing else.
      if (what.kind === 'tag' && !held.thing.isShared) return 'not_found'
      return watched(tx, what, now(), () => write(tx, by, { held, category }))
    })

  async function write(
    tx: DatabasePort,
    by: PersonId,
    { held, category }: { held: Held; category: SafetyCategory },
  ): Promise<Closed> {
    await tx.query(
      `insert into report (check_id, by_id, category, content, paths, reported_at) values ($1, $2, $3, $4, $5, clock_timestamp())
         on conflict (check_id, by_id) do update
           set category = case when ${rankOf('excluded')} > ${rankOf('report')} then excluded.category else report.category end,
               content = excluded.content, paths = excluded.paths, reported_at = excluded.reported_at, answered = false
           where report.content <> excluded.content or ${rankOf('excluded')} > ${rankOf('report')}`,
      [held.id, by, category, held.shown, held.seen.files.map(({ path }) => path)],
    )
    await rememberWhoReported(tx, held, by)
    // A picture is on too much to list, and a title isn't a thing of its own.
    if (isName(held.thing) && held.thing.kind !== 'circle') await startAnew(tx, [by])
    return closeIfEnough(tx, by, held, category)
  }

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
        return watched(tx, report, now(), () => undo(tx, reportId, report, held))
      })
      if (taken?.again) void look(taken.again)
      return taken !== null
    },
  }

  async function undo(
    tx: DatabasePort,
    reportId: string,
    report: SafetyThing,
    held: Held,
  ): Promise<{ again: SafetyThing | null } | null> {
    const [gone] = await tx.query<{ content: string }>('delete from report where id = $1 returning content', [reportId])
    if (!gone) return null
    // Others could see what was reported, so a second look at it needn't be waited for.
    const isSecondLook = ['checking', 'waiting'].includes(held.status) && gone.content === held.content
    if (held.status !== 'reported' && !isSecondLook) return { again: null }
    return { again: (await openAgain(tx, report, held)) ? report : null }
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

/** One that somebody else gave. */
const readsTitle = async (db: DatabasePort, personId: PersonId, threadId: string): Promise<boolean> =>
  (
    await db.query(`select 1 from thread where id = $1 and titled_by <> $2 and ${titleFor('$2')} = title`, [
      threadId,
      personId,
    ])
  ).length > 0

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
