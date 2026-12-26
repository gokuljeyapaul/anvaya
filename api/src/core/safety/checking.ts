import type { PersonId } from '@anvaya/shared'
import { AiFailed } from '../../integrations/ports'
import type { DatabasePort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import { keepForThePolice } from './child-case'
import { staysClosed } from './closing'
import { lookAtLeft } from './left'
import { createClosedFiles } from './closed-files'
import { createEverywhere } from './everywhere'
import { restAfter, whatWentWrong } from './failures'
import type { Rest } from './failures'
import { createLooking, NotCleanedYet, TooLongToShare } from './looking'
import type { LookingNeeds } from './looking'
import { OLD_WORDS_GO } from './looks'
import { OLD_DAYS_GO } from './money'
import { closeName, createOpening } from './opening'
import type { OpeningNeeds } from './opening'
import { CANT_BE_OPENED } from './rules'
import type { Verdict } from './rules'
import { contentOf, holdThing, readThing } from './things'
import type { Thing, Which } from './things'
import { watched } from './watched'

export interface CheckingNeeds extends LookingNeeds, OpeningNeeds {
  /** How long an answer waits for the look before it says that it is still being checked. */
  safetyWaitMs: number
  /** Makes the copies of files that have just arrived. */
  cleanFiles: () => Promise<void>
  /** Starts work on what was just opened, and clears what it replaced. Nobody waits for it. */
  wake: () => void
  background: (work: Promise<void>) => void
  report: (error: unknown) => void
  /** A story that nobody may see: what AI wrote down of it for this look goes. */
  forgetWritten: (tx: DatabasePort, turnId: string) => Promise<void>
}

/** They were here before everything was checked, and have yet to agree to that. */
export class CheckNeeded extends Error {
  override readonly name = 'CheckNeeded'
}

const PENDING = `status in ('checking', 'waiting', 'too_long')`
/** Whoever is looking has stopped halfway by then. */
const LONGEST_LOOK = '2 minutes'
/** After so many answers that were paid for and no use, nobody can look at it. */
const MOST_TRIES = 5
/** A check that goes on for longer doesn't end by itself any more. */
const LONGEST_CHECK = '1 day'

interface Check {
  id: string
  content: string
  authorId: PersonId | null
  /** They may close their account meanwhile. */
  authorName: string | null
  attempts: number
  isEndless: boolean
  /** Of this look. */
  from: string
}
const CHECK = `id, content, attempts, author_id as "authorId",
  (select coalesce(wanted_name, name) from person where id = author_id) as "authorName",
  status = 'checking' and began_at < now() - interval '${LONGEST_CHECK}' as "isEndless", clock_timestamp()::text as from`

/** Holds everything back that is new, looks at it, and opens it when it is fine. */
export function createChecking(needs: CheckingNeeds) {
  const { db, linkSecret, safetyWaitMs, cleanFiles, forgetWritten, wake, background, report } = needs
  const looking = createLooking(needs)
  const everywhere = createEverywhere(db, looking, linkSecret, needs.now)
  const open = createOpening(needs)

  /**
   * Only while it is still what was looked at: words that changed meanwhile wait for an answer of their own. So does a file
   * of which somebody said more meanwhile.
   */
  async function decide(thing: Thing, check: Check, seen: Verdict): Promise<boolean> {
    return db.transaction(async (tx) => {
      await holdThing(tx, thing)
      return watched(tx, thing, needs.now(), () => settle(tx, thing, check, seen))
    })
  }

  async function settle(tx: DatabasePort, thing: Thing, check: Check, seen: Verdict): Promise<boolean> {
    if (seen.about === 'child_sexual')
      await keepForThePolice(tx, { ...thing, author: check.authorId }, check.authorName)
    const isReported = seen.verdict === 'fine' && (await staysClosed(tx, thing, check.content, seen.intimate))
    const status = isReported ? 'reported' : seen.verdict
    const decided = await tx.query(
      `update safety_check set status = $3, about = $4, help = $5, pending = null,
                opened_at = case when $3 = 'fine' then coalesce(opened_at, now()) else opened_at end
          where id = $1 and content = $2 and ${PENDING}
            and ($3 <> 'fine' or not exists (select 1 from media join closed_file using (print)
                                              where media.path = any($6::text[]) and said_at >= $7::timestamptz))
         returning 1`,
      [check.id, check.content, status, seen.about, seen.help, thing.files.map(({ path }) => path), check.from],
    )
    if (decided.length === 0) return false
    if (status === 'fine') await open(tx, thing, check.id)
    else if (isReported) await closeName(tx, thing)
    else if (thing.kind === 'turn') await forgetWritten(tx, thing.id)
    return status === 'fine'
  }

  async function later(check: Check, status: Rest['status'], wait: string, wasPaid = false): Promise<void> {
    await db.query(
      `update safety_check set status = $3, next_try_at = now() + $4::interval * (attempts + 1),
              attempts = attempts + $5::int, began_at = case when $3 = 'checking' then began_at else now() end,
              pending = case when $3 = 'too_long' then null else pending end
        where id = $1 and content = $2 and ${PENDING}`,
      [check.id, check.content, status, wait, wasPaid ? 1 : 0],
    )
  }

  async function noteFailure(thing: Thing, check: Check, error: unknown): Promise<void> {
    const rest = restAfter(error)
    if (rest?.status === 'checking' && check.isEndless) {
      await decide(thing, check, CANT_BE_OPENED)
      return
    }
    if (rest) return later(check, rest.status, rest.wait)
    const { wasPaid, isHopeless } = whatWentWrong(error)
    // The original error may quote what was shared.
    if (!wasPaid && !(error instanceof AiFailed)) report(new PlainError(`A check was not finished: ${kindOf(error)}`))
    if (isHopeless || (wasPaid && check.attempts + 1 >= MOST_TRIES)) await decide(thing, check, CANT_BE_OPENED)
    else await later(check, 'waiting', '5 minutes', wasPaid)
  }

  /**
   * Something in it went, such as a file. What is left is looked at the next time. When nobody else may see
   * it any more, its look ends, and sharing it again begins another.
   */
  async function noteContent(which: Which): Promise<void> {
    await db.transaction(async (tx) => {
      await holdThing(tx, which)
      const thing = await readThing(tx, which)
      if (!thing) return
      if (!thing.isShared) {
        await tx.query(
          `update safety_check set status = 'taken_back', content = '', pending = null where ${which.kind}_id = $1 and ${PENDING}`,
          [which.id],
        )
        return
      }
      await tx.query(
        `update safety_check set content = $2, pending = $3::jsonb, next_try_at = now()
          where ${which.kind}_id = $1 and content <> $2 and ${PENDING}`,
        [which.id, await contentOf(linkSecret, thing), JSON.stringify(thing)],
      )
    })
  }

  async function hasChanged(which: Which, { content }: Check): Promise<boolean> {
    const thing = await readThing(db, which)
    return !thing || (await contentOf(linkSecret, thing)) !== content
  }

  /** True when others can see it now. */
  async function look(which: Which): Promise<boolean> {
    const [check] = await db.query<Check>(
      `select ${CHECK} from safety_check where ${which.kind}_id = $1 and ${PENDING}`,
      [which.id],
    )
    const found = check && (await readThing(db, which))
    if (!found) return false
    const thing = { ...found, author: found.author ?? check.authorId }
    if (!thing.isShared || (await hasChanged(which, check))) {
      await noteContent(which)
      return false
    }
    try {
      const seen = await looking.at(thing).catch(async (error: unknown) => {
        if (!(error instanceof NotCleanedYet)) throw error
        await cleanFiles()
        return looking.at({ ...thing, files: (await readThing(db, which))?.files ?? [] })
      })
      return await decide(thing, check, seen)
    } catch (error) {
      // Or a file in it was deleted meanwhile, and then this says nothing.
      if (!(await hasChanged(which, check))) await noteFailure(thing, check, error)
      return false
    }
  }

  /** Nobody waits for it. Does nothing when no look is due. Never throws. */
  function lookAgain(...marked: Which[]): Promise<void> {
    const lookAndTell = async (which: Which) => {
      if (await look(which)) wake()
    }
    const done = Promise.all(marked.map(lookAndTell)).then(
      () => undefined,
      (error: unknown) => {
        report(new PlainError(`A check was not finished: ${kindOf(error)}`))
      },
    )
    background(done)
    return done
  }

  /** Whatever had to wait, the oldest first, and a few at once, so that a slow one holds up less. Never throws. */
  async function tick(): Promise<void> {
    try {
      await everywhere.settle()
      for (let due = await takeDue(db); due.length > 0; due = await takeDue(db)) {
        await Promise.all(
          due.map(({ kind, id }) => (kind === 'left' ? lookAtLeft(db, looking, id) : look({ kind, id }))),
        )
      }
    } catch (error) {
      report(new PlainError(`Checks were not finished: ${kindOf(error)}`))
    }
  }

  return {
    open,
    lookAgain,
    /** Closes files wherever they are, or opens them again. What holds them follows by itself, in `tick`. */
    everywhere,
    /** Now, though nobody waits for it. */
    settleEverywhere: (): void => {
      background(tick())
    },

    /**
     * Closes it until it was looked at. Part of the change that shares it or says something else in it, after that. What
     * is only theirs, and what stays as it was, is left alone, but for something that nobody could look at: then this is
     * another try. `by` is whoever gave a name.
     */
    async mark(tx: DatabasePort, which: Which, by?: PersonId): Promise<void> {
      const thing = await readThing(tx, which)
      if (!thing?.isShared) return
      const { isLongMessage, isTooDear } = looking.lengths
      if (isTooDear(thing) || (isLongMessage(thing) && !(await wasOpen(tx, which)))) throw new TooLongToShare()
      const author = by ?? thing.author
      const paths = thing.files.map(({ path }) => path)
      // It may be somewhere else already, and now come to where it was reported.
      const isReportedHere = await createClosedFiles(tx).isReportedHere(paths, thing)
      const content = await contentOf(linkSecret, thing)
      const changed = await watched(tx, which, needs.now(), () =>
        tx.query(
          `insert into safety_check (${which.kind}_id, author_id, content, pending, status, next_try_at)
         values ($1, $2, $3, $5::jsonb, 'checking', now() + $4::interval)
         on conflict (${which.kind}_id) do update
           set author_id = excluded.author_id, content = excluded.content, status = 'checking', about = null,
               pending = excluded.pending, help = false, attempts = 0, began_at = now(), next_try_at = excluded.next_try_at,
               closed_since = case when safety_check.status in ('fine', 'reported') then now()
                                   else safety_check.closed_since end
           where safety_check.status <> 'for_admin' and (safety_check.content <> excluded.content
              or safety_check.status = 'taken_back' or (safety_check.status = 'held' and safety_check.about is null)
              or (safety_check.status = 'fine' and $6))
         returning 1`,
          [which.id, author, content, LONGEST_LOOK, JSON.stringify(thing), isReportedHere],
        ),
      )
      if (changed.length === 0) return
      const missing = await tx.query(
        'select 1 from person where id = $1 and login_id is not null and agreed_at is null',
        [author],
      )
      if (missing.length > 0) throw new CheckNeeded()
    },

    /** Nobody sees it any more, or somebody else says something there. Its look ends, and what was reported stays so. */
    async unmark(tx: DatabasePort, { kind, id }: Which): Promise<void> {
      await tx.query(
        `update safety_check set status = 'held', about = null, content = '', pending = null where ${kind}_id = $1`,
        [id],
      )
    },

    /** After the change. Whoever shared it mostly hears at once that all is well, and otherwise that it is being checked. */
    async settled(...marked: Which[]): Promise<void> {
      const done = lookAgain(...marked)
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([done, new Promise((resolve) => (timer = setTimeout(resolve, safetyWaitMs)))])
      clearTimeout(timer)
    },
    tick,
  }
}

export type Checking = ReturnType<typeof createChecking>

/** Others have it already, so a shorter limit comes too late for it. */
const wasOpen = async (tx: DatabasePort, { kind, id }: Which) =>
  (await tx.query(`select 1 from safety_check where ${kind}_id = $1 and opened_at is not null`, [id])).length > 0

/** Nobody else takes the same one meanwhile, so this always ends. One statement does it all, because every minute asks. */
const takeDue = (db: DatabasePort) =>
  db.query<Which | { kind: 'left'; id: string }>(
    `with gone as (${OLD_DAYS_GO}), forgotten as (${OLD_WORDS_GO}),
     due as (
       update safety_check set next_try_at = now() + $1::interval
        where id = any(array(select id from safety_check where ${PENDING} and next_try_at <= now()
                              order by closed_since, id limit 3 for update skip locked))
       returning kind, thing_id as id),
     gone_too as (
       update safety_left set next_try_at = now() + interval '1 hour'
        where id = (select id from safety_left where next_try_at <= now() order by left_at, id limit 1 for update skip locked)
       returning id)
     select kind, id from due union all select 'left', id from gone_too`,
    [LONGEST_LOOK],
  )
