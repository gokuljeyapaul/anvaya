import type { PersonId } from '@anvaya/shared'
import { decidedByAdmin } from '../../access/decided'
import type { TellAdmins } from '../admins'
import { AiFailed, STILL_LISTENING } from '../../integrations/ports'
import type { DatabasePort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import { keepForThePolice } from './child-case'
import { createLooking, NotCleanedYet } from './looking'
import type { LookingNeeds } from './looking'
import { NoMoneyForSafety, OLD_DAYS_GO } from './money'
import { closeName, createOpening } from './opening'
import type { OpeningNeeds } from './opening'
import { hasEnoughReports } from './reports'
import { CANT_BE_OPENED } from './rules'
import type { Verdict } from './rules'
import { contentOf, holdThing, readThing } from './things'
import type { Thing, Which } from './things'

export interface CheckingNeeds extends LookingNeeds, OpeningNeeds {
  /** How long an answer waits for the look before it says that it is still being checked. */
  safetyWaitMs: number
  /** Makes the copies of files that have just arrived. */
  cleanFiles: () => Promise<void>
  /** Starts work on what was just opened, and clears what it replaced. Nobody waits for it. */
  wake: () => void
  tellAdmins: TellAdmins
  background: (work: Promise<void>) => void
  report: (error: unknown) => void
}

/** They were here before everything was checked, and have yet to agree to that. */
export class CheckNeeded extends Error {
  override readonly name = 'CheckNeeded'
}

const PENDING = `status in ('checking', 'waiting')`
/** Whoever is looking has stopped halfway by then. */
const LONGEST_LOOK = '2 minutes'
/** After so many answers that were paid for and no use, nobody can look at it. */
const MOST_TRIES = 5

interface Check {
  id: string
  content: string
  authorId: PersonId | null
  attempts: number
}
const CHECK = 'id, content, attempts, author_id as "authorId"'

/** Holds everything back that is new, looks at it, and opens it when it is fine. */
export function createChecking(needs: CheckingNeeds) {
  const { db, linkSecret, safetyWaitMs, cleanFiles, wake, tellAdmins, background, report } = needs
  const looking = createLooking(needs)
  const open = createOpening(needs)

  /** Only while it is still what was looked at: words that changed meanwhile wait for an answer of their own. */
  async function decide(thing: Thing, check: Check, seen: Verdict): Promise<boolean> {
    return db.transaction(async (tx) => {
      await holdThing(tx, thing)
      if (seen.about === 'child_sexual') {
        const found = { ...thing, author: check.authorId }
        await keepForThePolice(tx, found)
        await tellAdmins(tx, { ...found, content: check.content, about: seen.about }, 'child')
      }
      const status = await statusOf(tx, thing.id, check.content, seen)
      const decided = await tx.query(
        `update safety_check set status = $3, about = $4, help = $5
          where id = $1 and content = $2 and ${PENDING} returning 1`,
        [check.id, check.content, status, seen.about, seen.help],
      )
      if (decided.length === 0 || status !== 'fine') return false
      if (await hasEnoughReports(tx, check.id)) {
        await tx.query(`update safety_check set status = 'reported' where id = $1`, [check.id])
        await closeName(tx, thing)
        return false
      }
      await open(tx, thing, check.id)
      return true
    })
  }

  async function later(check: Check, status: 'checking' | 'waiting', wait: string, wasPaid = false): Promise<void> {
    await db.query(
      `update safety_check set status = $3, next_try_at = now() + $4::interval * (attempts + 1),
              attempts = attempts + $5::int
        where id = $1 and content = $2 and ${PENDING}`,
      [check.id, check.content, status, wait, wasPaid ? 1 : 0],
    )
  }

  async function noteFailure(thing: Thing, check: Check, error: unknown): Promise<void> {
    const wait = goesOnAfter(error)
    if (wait) return later(check, 'checking', wait)
    if (error instanceof NoMoneyForSafety) return later(check, 'waiting', '1 hour')
    const { wasPaid, isHopeless } = whatWentWrong(error)
    // The original error may quote what was shared.
    if (!wasPaid && !(error instanceof AiFailed)) report(new PlainError(`A check was not finished: ${kindOf(error)}`))
    if (isHopeless || (wasPaid && check.attempts + 1 >= MOST_TRIES)) await decide(thing, check, CANT_BE_OPENED)
    else await later(check, 'waiting', '5 minutes', wasPaid)
  }

  /** Something in it went, such as a child's nickname. What is left is looked at the next time. */
  async function noteContent(which: Which): Promise<void> {
    await db.transaction(async (tx) => {
      await holdThing(tx, which)
      const thing = await readThing(tx, which)
      if (!thing) return
      await tx.query(
        `update safety_check set content = $2, next_try_at = now()
          where ${which.kind}_id = $1 and content <> $2 and ${PENDING}`,
        [which.id, await contentOf(linkSecret, thing)],
      )
    })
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
    if ((await contentOf(linkSecret, found)) !== check.content) {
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
      await noteFailure(thing, check, error)
      return false
    }
  }

  async function lookAndTell(which: Which): Promise<void> {
    if (await look(which)) wake()
  }

  return {
    open,

    /**
     * Closes it until it was looked at. Part of the change that shares it or says something else in it, after that. What
     * is only theirs, and what stays as it was, is left alone. `by` is whoever gave a name.
     */
    async mark(tx: DatabasePort, which: Which, by?: PersonId): Promise<void> {
      const thing = await readThing(tx, which)
      if (!thing?.isShared) return
      const author = by ?? thing.author
      const changed = await tx.query(
        `insert into safety_check (${which.kind}_id, author_id, content, status, next_try_at)
         values ($1, $2, $3, 'checking', now() + $4::interval)
         on conflict (${which.kind}_id) do update
           set author_id = excluded.author_id, content = excluded.content, status = 'checking', about = null,
               help = false, attempts = 0, next_try_at = excluded.next_try_at,
               closed_since = case when safety_check.status in ('fine', 'reported') then now()
                                   else safety_check.closed_since end
           where safety_check.content <> excluded.content
         returning 1`,
        [which.id, author, await contentOf(linkSecret, thing), LONGEST_LOOK],
      )
      if (changed.length === 0) return
      const missing = await tx.query(
        'select 1 from person where id = $1 and login_id is not null and agreed_at is null',
        [author],
      )
      if (missing.length > 0) throw new CheckNeeded()
    },

    /** After the change. Whoever shared it mostly hears at once that all is well, and otherwise that it is being checked. */
    async settled(...marked: Which[]): Promise<void> {
      const looks = Promise.all(marked.map(lookAndTell)).then(() => undefined)
      const done = looks.catch((error: unknown) => {
        report(new PlainError(`A check was not finished: ${kindOf(error)}`))
      })
      background(done)
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([done, new Promise((resolve) => (timer = setTimeout(resolve, safetyWaitMs)))])
      clearTimeout(timer)
    },

    /** Whatever had to wait, the oldest first. Never throws. */
    async tick(): Promise<void> {
      try {
        for (let due = await takeDue(db); due; due = await takeDue(db)) await look(due)
      } catch (error) {
        report(new PlainError(`Checks were not finished: ${kindOf(error)}`))
      }
    },
  }
}

/** What an admin decided counts for more, also when its author goes back to what it said then. */
async function statusOf(
  tx: DatabasePort,
  id: string,
  content: string,
  { verdict }: Verdict,
): Promise<Verdict['verdict']> {
  const decided = await decidedByAdmin(tx, id, content)
  if (decided === null) return verdict
  return decided === 'open' ? 'fine' : 'held'
}

/** Nothing is wrong: it only takes longer. */
function goesOnAfter(error: unknown): string | null {
  if (error instanceof NotCleanedYet) return '1 minute'
  return error instanceof AiFailed && error.name === STILL_LISTENING ? '30 seconds' : null
}

function whatWentWrong(error: unknown): { wasPaid: boolean; isHopeless: boolean } {
  if (error instanceof AiFailed) return { wasPaid: error.failure.charged, isHopeless: error.failure.next === 'give_up' }
  // A provider that answers with nonsense was paid for it all the same.
  return { wasPaid: kindOf(error) === 'UnusableAnswer', isHopeless: false }
}

export type Checking = ReturnType<typeof createChecking>

/** Nobody else takes the same one meanwhile, so this always ends. One statement does it all, because every minute asks. */
async function takeDue(db: DatabasePort): Promise<Which | null> {
  const [due] = await db.query<Which>(
    `with gone as (${OLD_DAYS_GO})
     update safety_check set next_try_at = now() + $1::interval
      where id = (select id from safety_check where ${PENDING} and next_try_at <= now()
                   order by closed_since, id limit 1 for update skip locked)
     returning kind, thing_id as id`,
    [LONGEST_LOOK],
  )
  return due ?? null
}
