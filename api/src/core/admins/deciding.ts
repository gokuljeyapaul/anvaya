import { PersonId } from '@anvaya/shared'
import type { Input, SafetyThing } from '@anvaya/shared'
import type { Counting } from '../../access/counting'
import { closedForAdmins, isOpenChildCase, isOfItsFiles } from '../../access/decided'
import { ONLY_IF_OPENED } from '../../access/opened'
import { isName } from '../../access/names'
import type { DatabasePort } from '../../integrations/ports'
import { besideOf, closeName, contentOf, createClosedFiles, holdCheck, holdThing, readThing, watched } from '../safety'
import type { Checking, Thing, Which } from '../safety'
import { findCase, holdCase } from './case'
import { answer } from './answering'
import type { Case, NoCase } from './case'
import { disputeOnce } from './disputing'
import type { TellAdmins } from './opening'
import { createHolds } from './holds'
import { writeDown } from './records'

export interface DecidingNeeds {
  db: DatabasePort
  now: () => Date
  counting: Pick<Counting, 'within'>
  linkSecret: string
  tellAdmins: TellAdmins
  safety: Pick<Checking, 'open' | 'everywhere' | 'settleEverywhere'>
  /** Starts work on what was just opened, and tells whom it waits for. Nobody waits for it. */
  wake: () => void
}

/** As many as somebody can report. */
const DAILY_MAX = 10

/** What happens to a thing once somebody has decided. Always the thing first, then its check, then its case. */
export function createDeciding({ db, now: clock, counting, linkSecret, tellAdmins, safety, wake }: DecidingNeeds) {
  const holds = createHolds(safety.everywhere)

  /** Null when it says something else by now, or has gone. */
  async function holdLooked(tx: DatabasePort, { what, content }: Case): Promise<Looked | null> {
    const [check] = await tx.query<Looked['check']>(
      'select id, status from safety_check where thing_id = $1 and content = $2 for update',
      [what.id, content],
    )
    const thing = check && (await readThing(tx, what))
    return thing ? { check, thing } : null
  }

  async function letThrough(tx: DatabasePort, { what, content }: Case, { check, thing }: Looked): Promise<void> {
    if (check.status === 'fine') return
    // Its author may have said more while it was closed, and nobody has looked at that.
    const now = await contentOf(linkSecret, thing)
    const paths = isName(what) ? [] : thing.files.map(({ path }) => path)
    const isClosed = await createClosedFiles(tx).isClosedBesides(paths, thing)
    const closed = (await closedForAdmins(tx, what.id)) ?? (isClosed ? 'held' : 'fine')
    // Nor has an admin seen what somebody is called beside it.
    const beside = await besideOf(linkSecret, thing)
    const status = now !== content || (closed === 'fine' && beside !== '') ? 'checking' : closed
    await tx.query(
      `update safety_check set status = $2, content = $3, beside = $5, pending = $4::jsonb, attempts = 0, began_at = now(),
              next_try_at = now(), about = case when $2 in ('held', 'for_admin') then null else about end,
              opened_at = ${ONLY_IF_OPENED}
        where id = $1`,
      [check.id, status, now, status === 'checking' ? JSON.stringify(thing) : null, beside],
    )
    if (status === 'fine') await safety.open(tx, what, check.id)
  }

  /**
   * Its author has changed what a case was about, and nobody has looked at the new words. After a yes they are looked
   * at, whoever said something of the old ones, but nothing goes against an order or a no about a child. A no closes
   * what it says today, too.
   */
  async function lookAnew(tx: DatabasePort, what: Which, decision: 'open' | 'closed'): Promise<void> {
    const thing = await readThing(tx, what)
    if (!thing) return
    const closed = await closedForAdmins(tx, what.id)
    if (closed) {
      if (closed === 'for_admin' && decision === 'closed') await closeToday(tx, what)
      return
    }
    await tx.query(
      `update safety_check set status = 'checking', about = null, content = $3, beside = $4, pending = $2::jsonb,
              attempts = 0, began_at = now(), next_try_at = now()
        where thing_id = $1 and content <> '' and ((status = 'held' and about is null) or (status = 'for_admin' and $5))`,
      [
        what.id,
        JSON.stringify(thing),
        await contentOf(linkSecret, thing),
        await besideOf(linkSecret, thing),
        decision === 'open',
      ],
    )
  }

  /** False when there is nothing left to decide about. */
  async function carryOut(tx: DatabasePort, held: Case, decision: 'open' | 'closed'): Promise<boolean> {
    const looked = await holdLooked(tx, held)
    if (!looked && !['child', 'order'].includes(held.why)) return false
    const older = await answer(tx, held, decision)
    // Closing says nothing against an answer about something else that it said before.
    await tx.query(
      `update report set answered = $3 where check_id = (select id from safety_check where thing_id = $1)
          and (content = $2 or ($3 and content = any($5)) or (${isOfItsFiles('$4')} and $3 and not exists (
                select 1 from admin_case where thing_id = $1 and content = report.content and ${isOpenChildCase()})))`,
      [
        held.what.id,
        held.content,
        decision === 'open',
        looked?.thing.files.map(({ path }) => path) ?? [],
        older.map(({ content }) => content),
      ],
    )
    // First, so that nothing but another reason keeps it closed.
    await holds.decide(tx, held, decision, older)
    if (!looked) {
      await lookAnew(tx, held.what, decision)
      return true
    }
    if (decision === 'open') await letThrough(tx, held, looked)
    else await close(tx, held.what, looked.check, held.why === 'child' && !isName(held.what))
    return true
  }

  return {
    /** Something may have changed since they looked at it. Then there is nothing here to decide any more. */
    async decide(
      admin: PersonId,
      { caseId, decision, version, reason }: Input<'decideCase'>,
    ): Promise<'decided' | 'look_again' | NoCase> {
      const decided = await db.transaction(async (tx) => {
        const found = await findCase(tx, admin, caseId)
        if (found) await holdThing(tx, found.what)
        const held = await holdCase(tx, admin, caseId)
        if (typeof held === 'string') return held
        if (!held.isHere) return 'not_found'
        if (held.version !== version || held.isOvertaken) return 'look_again'
        if (!(await watched(tx, held.what, clock(), () => carryOut(tx, held, decision)))) return 'not_found'
        await writeDown(tx, admin, decision === 'open' ? 'let_through' : 'kept_closed', held, {
          reason: reason ?? null,
        })
        return 'decided'
      })
      if (decided !== 'decided') return decided
      safety.settleEverywhere()
      wake()
      return decided
    },

    /** Closed at once. Whoever is in it can't be the one who does that. */
    async takeOrder(admin: PersonId, what: SafetyThing): Promise<{ id: string } | NoCase> {
      const taken: { id: string } | NoCase = await db
        .transaction(async (tx) => {
          await holdThing(tx, what)
          if (!(await readThing(tx, what))?.isShared) return 'not_found'
          const checked = await holdCheck(tx, linkSecret, what)
          if (!checked) return 'not_found'
          const { thing, seen, content } = checked
          // Somebody without an account may have had their name typed by another. The order isn't about that one.
          const author = what.kind === 'person' ? PersonId.parse(what.id) : thing.author
          const id = await tellAdmins(tx, { ...thing, author, content, about: null }, 'order')
          const held = await holdCase(tx, admin, id)
          if (typeof held === 'string') throw new NotTheirs()
          const paths = [...thing.files, ...seen.files].map(({ path }) => path)
          await watched(tx, what, clock(), async () => {
            await close(tx, what, checked, true)
            // Also the name that others still see, while a new one waits.
            await closeName(tx, what)
            await holds.takeOrder(tx, id, paths)
          })
          // What an admin let through as not about a child is from now on only about the order.
          await tx.query(
            `update admin_case set decision = 'closed', stands = 'closed', is_disputed = false, is_ordered = true,
                    why = case when stands = 'open' then 'order' else why end
              where id = $1`,
            [id],
          )
          await writeDown(tx, admin, 'took_order', held)
          return { id }
        })
        .catch((error: unknown) => {
          if (error instanceof NotTheirs) return 'not_yours_to_decide'
          throw error
        })
      if (typeof taken !== 'string') safety.settleEverywhere()
      return taken
    },

    /** By its author, about what it says now. Repeating it changes nothing, and nor does a third time. */
    async dispute(author: PersonId, { what }: Input<'dispute'>): Promise<'disputed' | 'not_found' | 'too_many_tries'> {
      const limit = { kind: 'dispute', of: author, most: DAILY_MAX }
      const work = () => db.transaction((tx) => disputeOnce(tx, { linkSecret, tellAdmins }, author, what))
      const outcome = await counting.within([limit], work, (done) => done === 'disputed')
      wake()
      return outcome === 'nothing_new' ? 'disputed' : outcome
    },
  }
}

/** While it says what the case is about. */
interface Looked {
  check: { id: string; status: string }
  thing: Thing
}

/** Nothing of an order may stay behind when whoever took it is part of it. */
class NotTheirs extends Error {
  override readonly name = 'NotTheirs'
}

async function closeToday(tx: DatabasePort, what: Which): Promise<void> {
  const [check] = await tx.query<{ id: string; status: string }>(
    `select id, status from safety_check where thing_id = $1 and content <> '' for update`,
    [what.id],
  )
  if (check) await close(tx, what, check, true)
}

/** `isForAdmins` when only an admin can open it again, and nothing its author does. */
async function close(
  tx: DatabasePort,
  what: Which,
  { id, status }: { id: string; status: string },
  isForAdmins: boolean,
): Promise<void> {
  await tx.query(
    `update safety_check set closed_since = case when status = 'fine' then now() else closed_since end, pending = null,
            status = case when status = 'for_admin' or $2 then 'for_admin' else 'held' end
      where id = $1`,
    [id, isForAdmins],
  )
  if (status === 'fine') await closeName(tx, what)
}
