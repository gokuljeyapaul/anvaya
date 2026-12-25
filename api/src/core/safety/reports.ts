import type { Input, Output, PersonId, Report, SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { Can } from '../../access/can'
import type { Counting } from '../../access/counting'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { isoTime } from '../time'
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
}

const DAILY_MAX = 10
/** One is enough with these. An intimate picture has to be gone within hours of a complaint. */
const SERIOUS: SafetyCategory[] = ['child_sexual', 'intimate']
const REPORT = `report.id, json_build_object('kind', looked.kind, 'id', looked.thing_id) as what,
  ${isoTime('report.reported_at')} as "reportedAt"`
const FROM = 'from report join safety_check looked on looked.id = report.check_id'
const AT = microseconds('report.reported_at')

/** Two people, or one with something serious, about what it says now. Never once an admin let exactly that through. */
export async function hasEnoughReports(tx: DatabasePort, checkId: string): Promise<boolean> {
  const [found] = await tx.query<{ enough: boolean }>(
    `select count(*) > 1 or coalesce(bool_or(category = any($2::text[])), false) as enough
       from report join safety_check looked on looked.id = report.check_id
      where looked.id = $1 and report.content = looked.content and not exists (
        select 1 from admin_case opened
         where opened.thing_id = looked.thing_id and opened.content = looked.content and opened.decision = 'open')`,
    [checkId, SERIOUS],
  )
  return found?.enough ?? false
}

/** Nobody is told who reported something, and its author not even that anybody did. */
export function createReports({ db, linkSecret, counting, can, open, tellAdmins }: ReportsNeeds) {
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

  const save = (by: PersonId, { what, category }: Input<'report'>) =>
    db.transaction(async (tx): Promise<'reported' | 'not_found'> => {
      const held = await holdCheck(tx, linkSecret, what)
      if (!held || held.check.authorId === by) return 'not_found'
      const { thing, check } = held
      await tx.query(
        `insert into report (check_id, by_id, category, content)
         select id, $2, $3, content from safety_check where id = $1 on conflict (check_id, by_id) do nothing`,
        [check.id, by, category],
      )
      if (check.status === 'fine' && (await hasEnoughReports(tx, check.id))) {
        await tx.query(`update safety_check set status = 'reported', closed_since = now() where id = $1`, [check.id])
        await closeName(tx, what)
        const why = category === 'child_sexual' ? 'child' : 'reported'
        const seen = { ...thing, author: check.authorId, content: check.content, about: category }
        if (SERIOUS.includes(category)) await tellAdmins(tx, seen, why)
      }
      return 'reported'
    })

  return {
    /** Only what reached them. It is hidden from them at once. */
    async report(by: PersonId, input: Input<'report'>): Promise<Report | 'not_found' | 'too_many_tries'> {
      const before = await find(by, input.what)
      if (before) return before
      if (!(await mayReport(by, input.what))) return 'not_found'
      const limit = { kind: 'report', of: by, most: DAILY_MAX }
      const saved = await counting.within(
        [limit],
        () => save(by, input),
        (outcome) => outcome === 'reported',
      )
      return saved === 'reported' ? ((await find(by, input.what)) ?? 'not_found') : saved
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

    /** False when there is no such report of theirs. What only reports had closed opens again. */
    async takeBack(by: PersonId, { reportId }: Input<'takeBackReport'>): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [report] = await tx.query<SafetyThing & { checkId: string }>(
          `select looked.kind, looked.thing_id as id, looked.id as "checkId" ${FROM}
            where report.id = $1 and report.by_id = $2`,
          [reportId, by],
        )
        if (!report) return false
        await holdThing(tx, report)
        await tx.query('select 1 from safety_check where id = $1 for update', [report.checkId])
        const taken = await tx.query('delete from report where id = $1 returning 1', [reportId])
        if (taken.length > 0 && !(await hasEnoughReports(tx, report.checkId))) {
          const opened = await tx.query(
            `update safety_check set status = 'fine' where id = $1 and status = 'reported' returning 1`,
            [report.checkId],
          )
          if (opened.length > 0) await open(tx, report, report.checkId)
        }
        return taken.length > 0
      })
    },
  }
}

interface Held {
  thing: Thing
  check: { id: string; status: string; content: string; authorId: PersonId | null }
}

/** What was here before has no fingerprint, or no check at all. It gets one now, so the next report is about the same. */
export async function holdCheck(tx: DatabasePort, linkSecret: string, what: SafetyThing): Promise<Held | null> {
  await holdThing(tx, what)
  const thing = await readThing(tx, what)
  if (!thing) return null
  await tx.query(
    `insert into safety_check (${what.kind}_id, author_id, content, status) values ($1, $2, $3, 'fine')
     on conflict (${what.kind}_id) do update set content = excluded.content where safety_check.content = ''`,
    [what.id, what.kind === 'person' ? what.id : thing.author, await contentOf(linkSecret, thing)],
  )
  const [check] = await tx.query<Held['check']>(
    `select id, status, content, author_id as "authorId" from safety_check where ${what.kind}_id = $1 for update`,
    [what.id],
  )
  return check ? { thing, check } : null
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
