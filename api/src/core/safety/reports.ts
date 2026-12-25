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
import { isName, reasonToClose, tellOfReports } from './closing'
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
}

const DAILY_MAX = 10
const REPORT = `report.id, json_build_object('kind', looked.kind, 'id', looked.thing_id) as what,
  ${isoTime('report.reported_at')} as "reportedAt"`
const FROM = 'from report join safety_check looked on looked.id = report.check_id'
const AT = microseconds('report.reported_at')

/** Nobody is told who reported something, and its author not even that anybody did. */
export function createReports({ db, linkSecret, counting, can, open, tellAdmins, wake, look }: ReportsNeeds) {
  async function mayReport(personId: PersonId, { kind, id }: SafetyThing): Promise<boolean> {
    const caller = { kind: 'member', personId } as const
    if (kind === 'post') return can(caller, 'see_post', { kind, id })
    if (kind === 'letter') return can(caller, 'see_letter', { kind, id })
    if (kind === 'memory') return can(caller, 'see_memory', { kind, id })
    if (kind === 'turn') return can(caller, 'hear', { kind, id })
    if (kind === 'circle') return can(caller, 'see_circle', { kind, id })
    return shareACircle(db, personId, id)
  }

  async function find(by: PersonId, { kind, id }: SafetyThing): Promise<Report | null> {
    const [report] = await db.query<Report>(
      `select ${REPORT} ${FROM} where looked.${kind}_id = $1 and report.by_id = $2`,
      [id, by],
    )
    return report ?? null
  }

  /** Closes it when that is enough. True when it has to be looked at again. */
  async function closeIfEnough(tx: DatabasePort, held: Held, category: SafetyCategory): Promise<boolean> {
    const { id, status, thing } = held
    const isLetThrough = (await decidedByAdmin(tx, thing.id, held.shown)) === 'open'
    if (category === 'child_sexual' && !isName(thing)) {
      await keepForThePolice(tx, thing)
      await tellAdmins(tx, { ...thing, content: held.shown, about: category }, 'child')
      // They have seen exactly this, and hear of it once more.
      if (isLetThrough) return false
      await tx.query(
        `update safety_check set status = 'for_admin', about = $2, pending = null, closed_since = now() where id = $1`,
        [id, category],
      )
      return false
    }
    const why = await reasonToClose(tx, thing, held.shown)
    // What others see may be another name than the one that waits, and then only that one closes.
    if (why !== null && isName(thing)) await closeName(tx, thing)
    if (why === null || status !== 'fine') return false
    return closeFor(tx, held, why)
  }

  async function closeFor(
    tx: DatabasePort,
    { id, thing, shown }: Held,
    why: NonNullable<Awaited<ReturnType<typeof reasonToClose>>>,
  ): Promise<boolean> {
    const isLook = why === 'look'
    await tx.query(
      `update safety_check set status = $2, pending = $3::jsonb, attempts = 0, began_at = now(), next_try_at = now(),
              closed_since = case when status = 'fine' then now() else closed_since end
        where id = $1`,
      [id, isLook ? 'checking' : 'reported', isLook ? JSON.stringify(thing) : null],
    )
    if (!isLook) await tellOfReports(tx, tellAdmins, thing, shown)
    return isLook
  }

  const save = (by: PersonId, { what, category }: Input<'report'>) =>
    db.transaction(async (tx) => {
      const held = await holdCheck(tx, linkSecret, what)
      if (!held || held.author === by) return 'not_found'
      await tx.query(
        `insert into report (check_id, by_id, category, content) values ($1, $2, $3, $4)
         on conflict (check_id, by_id) do update
           set category = excluded.category, content = excluded.content, reported_at = now()
           where report.content <> excluded.content`,
        [held.id, by, category, held.shown],
      )
      return { again: await closeIfEnough(tx, held, category) }
    })

  return {
    /** Only what reached them. It is hidden from them at once. A name that is new since then can be reported anew. */
    async report(by: PersonId, input: Input<'report'>): Promise<Report | 'not_found' | 'too_many_tries'> {
      const before = await find(by, input.what)
      if (before && !isName(input.what)) return before
      if (!(await mayReport(by, input.what))) return 'not_found'
      const limit = { kind: 'report', of: by, most: DAILY_MAX }
      const saved = await counting.within(
        [limit],
        () => save(by, input),
        (outcome) => outcome !== 'not_found',
      )
      if (typeof saved === 'string') return saved
      if (saved.again) void look(input.what)
      wake()
      return (await find(by, input.what)) ?? 'not_found'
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

interface Held {
  id: string
  status: string
  author: PersonId | null
  thing: Thing
  /** What was looked at, and what others see now. They differ while a new name waits. */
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
  return { ...check, thing: { ...thing, author: check.author }, shown: await contentOf(linkSecret, seen) }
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
