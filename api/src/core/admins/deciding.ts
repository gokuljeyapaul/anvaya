import { PersonId } from '@anvaya/shared'
import type { AdminCase, Input, SafetyThing } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { closeName, contentOf, holdCheck, holdThing, readThing } from '../safety'
import type { Checking, Which } from '../safety'
import { findCase, holdCase } from './case'
import type { Case, NoCase } from './case'
import type { TellAdmins } from './opening'
import { writeDown } from './records'

export interface DecidingNeeds {
  db: DatabasePort
  linkSecret: string
  tellAdmins: TellAdmins
  safety: Pick<Checking, 'open' | 'everywhere' | 'settleEverywhere'>
  /** Starts work on what was just opened, and tells whom it waits for. Nobody waits for it. */
  wake: () => void
}

const MOST_DISPUTES = 2

/** What waits only for an admin has a status of its own, and its author gets it out of that by nothing they do. */
const DISPUTED = `case when status = 'for_admin' then status else 'disputed' end`

/** What happens to a thing once somebody has decided. Always the thing first, then its check, then its case. */
export function createDeciding({ db, linkSecret, tellAdmins, safety, wake }: DecidingNeeds) {
  /** False when it says something else by now. */
  async function apply(tx: DatabasePort, { what, content, why }: Case, decision: 'open' | 'closed'): Promise<boolean> {
    const [check] = await tx.query<{ id: string; status: string }>(
      'select id, status from safety_check where thing_id = $1 and content = $2 for update',
      [what.id, content],
    )
    const thing = check && (await readThing(tx, what))
    if (!check || !thing) return false
    if (decision === 'closed') {
      await close(tx, what, check, why === 'child' && check.status === 'fine')
      return true
    }
    if (check.status === 'fine') return true
    // Its author may have said more while it was closed, and nobody has looked at that.
    const now = await contentOf(linkSecret, thing)
    await tx.query(
      `update safety_check set status = $2, content = $3, pending = $4::jsonb, attempts = 0, began_at = now(),
              next_try_at = now(),
              opened_at = case when $2 = 'fine' then coalesce(opened_at, now()) else opened_at end
        where id = $1`,
      now === content ? [check.id, 'fine', now, null] : [check.id, 'checking', now, JSON.stringify(thing)],
    )
    if (now === content) await safety.open(tx, what, check.id)
    return true
  }

  /**
   * Copies of what a child case or an order is about open and close with it, wherever they are. The files are those that
   * it had then: its author may have changed or deleted it since.
   */
  async function decideCopies(tx: DatabasePort, caseId: string, decision: 'open' | 'closed', now: string[] = []) {
    const [found] = await tx.query<{ thingId: string; why: AdminCase['why']; paths: string[] }>(
      `select thing_id as "thingId", why,
              coalesce((select paths from child_case where id = child_case_id),
                       array(select path from closed_file where because_of = thing_id and about is null)) as paths
         from admin_case where id = $1 and why in ('child', 'order')`,
      [caseId],
    )
    if (!found) return
    const paths = [...new Set([...found.paths, ...now])]
    const about = found.why === 'child' ? 'child_sexual' : null
    await safety.everywhere[decision === 'open' ? 'open' : 'close'](paths, found.thingId, about, tx)
  }

  return {
    /** Something may have changed since they looked at it. Then there is nothing here to decide any more. */
    async decide(admin: PersonId, { caseId, decision }: Input<'decideCase'>): Promise<'decided' | NoCase> {
      const decided = await db.transaction(async (tx) => {
        const found = await findCase(tx, admin, caseId)
        if (found) await holdThing(tx, found.what)
        const held = await holdCase(tx, admin, caseId)
        if (typeof held === 'string') return held
        const isThere = await apply(tx, held, decision)
        if (!isThere && !['child', 'order'].includes(held.why)) return 'not_found'
        await tx.query(`update admin_case set decision = $2, stays_open = $2 = 'open' where id = $1`, [
          caseId,
          decision,
        ])
        await decideCopies(tx, caseId, decision)
        await writeDown(tx, admin, decision === 'open' ? 'let_through' : 'kept_closed', held)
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
          const { thing, content } = checked
          // Somebody without an account may have had their name typed by another. The order isn't about that one.
          const author = what.kind === 'person' ? PersonId.parse(what.id) : thing.author
          const id = await tellAdmins(tx, { ...thing, author, content, about: null }, 'order')
          const held = await holdCase(tx, admin, id)
          if (typeof held === 'string') throw new NotTheirs()
          await close(tx, what, checked, true)
          await tx.query(`update admin_case set decision = 'closed', stays_open = false where id = $1`, [id])
          await decideCopies(
            tx,
            id,
            'closed',
            thing.files.map(({ path }) => path),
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
    async dispute(author: PersonId, { what }: Input<'dispute'>): Promise<'disputed' | 'not_found'> {
      const outcome = await db.transaction(async (tx) => {
        await holdThing(tx, what)
        const [check] = await tx.query<Held>(
          `select id, status, content, about from safety_check where ${what.kind}_id = $1 and author_id = $2 for update`,
          [what.id, author],
        )
        const thing = check && (await readThing(tx, what))
        if (!thing) return 'not_found'
        if (['checking', 'waiting', 'too_long', 'taken_back', 'disputed', 'fine'].includes(check.status))
          return 'disputed'
        const caseId = await tellAdmins(
          tx,
          { ...thing, author, content: check.content, about: check.about },
          'disputed',
        )
        const [before] = await tx.query<{ decision: AdminCase['decision']; disputes: number }>(
          'select decision, disputes from admin_case where id = $1 for update',
          [caseId],
        )
        const alreadyWaits = before?.decision === 'waiting' && before.disputes > 0
        if (!before || alreadyWaits || before.disputes >= MOST_DISPUTES) return 'disputed'
        await tx.query('update admin_case set disputes = disputes + 1 where id = $1', [caseId])
        await tx.query(`update safety_check set status = ${DISPUTED} where id = $1`, [check.id])
        if (before.decision !== 'waiting') await tellAdmins.again(tx, caseId)
        return 'disputed'
      })
      wake()
      return outcome
    },
  }
}

interface Held {
  id: string
  status: string
  content: string
  about: AdminCase['about']
}

/** Nothing of an order may stay behind when whoever took it is part of it. */
class NotTheirs extends Error {
  override readonly name = 'NotTheirs'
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
