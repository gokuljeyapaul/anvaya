import type { PersonId } from '@anvaya/shared'
import { closedForAChild } from '../../access/decided'
import { ONLY_IF_OPENED } from '../../access/opened'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { keepForThePolice } from './child-case'
import { isLetThrough, staysClosed, tellOfReports } from './closing'
import { PENDING } from './due'
import { closeName } from './opening'
import type { Opening } from './opening'
import type { Verdict } from './rules'
import { holdThing } from './things'
import type { Thing } from './things'
import { watched } from './watched'

export interface Check {
  id: string
  content: string
  beside: string
  authorId: PersonId | null
  /** They may close their account meanwhile. */
  authorName: string | null
  attempts: number
  isEndless: boolean
  /** Of this look. */
  from: string
}

export interface ConcludingNeeds {
  db: DatabasePort
  now: () => Date
  tellAdmins: TellAdmins
  /** Starts work on what was just opened, and clears what it replaced. Nobody waits for it. */
  wake: () => void
  /** A story that nobody may see: what AI wrote down of it for this look goes. */
  forgetWritten: (tx: DatabasePort, turnId: string) => Promise<void>
}

/** What a look means for a thing. */
export function createConclude({ db, now, tellAdmins, wake, forgetWritten }: ConcludingNeeds, open: Opening) {
  /** A look is no reason to open what somebody reported. */
  async function statusOf(tx: DatabasePort, thing: Thing, { content }: Check, seen: Verdict, isLet: boolean) {
    if (!isLet && seen.verdict !== 'fine') return seen.verdict
    const closed = await closedForAChild(tx, thing.id)
    if (closed) return closed
    return (await staysClosed(tx, thing, content, seen.intimate)) ? 'reported' : 'fine'
  }

  async function keepAndTell(tx: DatabasePort, found: Thing, { content, authorName }: Check): Promise<void> {
    await keepForThePolice(tx, found, authorName)
    const caseId = await tellAdmins(tx, { ...found, content, about: 'child_sexual' }, 'child')
    // It is new to whoever let it through before, such as what somebody is called beside it.
    await tx.query('update admin_case set stands = null where id = $1 and stands = $2', [caseId, 'open'])
  }

  /** True when somebody was told that it was reported. */
  async function carryOut(tx: DatabasePort, found: Thing, check: Check, status: string): Promise<boolean> {
    if (status === 'fine') await open(tx, found, check.id)
    else if (status === 'reported') {
      await closeName(tx, found)
      await tellOfReports(tx, tellAdmins, found, check.content)
    } else if (found.kind === 'turn') await forgetWritten(tx, found.id)
    return status === 'reported'
  }

  interface Concluded {
    isOpen: boolean
    isTold: boolean
  }

  async function settle(
    tx: DatabasePort,
    thing: Thing,
    check: Check,
    { seen, isBeside }: { seen: Verdict; isBeside: boolean },
  ): Promise<Concluded> {
    const found = { ...thing, author: check.authorId }
    // An admin let exactly this through before, and its author has gone back to it.
    const isLet = await isLetThrough(tx, found, check.content)
    if (isBeside && !isLet) return { isOpen: false, isTold: false }
    const isLetAll = isLet && !isBeside
    const isOfAChild = seen.about === 'child_sexual' && !isLetAll
    if (isOfAChild) await keepAndTell(tx, found, check)
    const status = await statusOf(tx, thing, check, seen, isLetAll)
    const paths = thing.files.map(({ path }) => path)
    const decided = await tx.query(
      `update safety_check set status = $3, about = $4, help = $5, pending = null,
              opened_at = ${ONLY_IF_OPENED}
        where id = $1 and content = $2 and beside = $8 and ${PENDING}
          and ($3 <> 'fine' or not exists (select 1 from media join closed_file using (print)
                                            where media.path = any($6::text[]) and said_at >= $7::timestamptz))
       returning 1`,
      [check.id, check.content, status, seen.about, seen.help, paths, check.from, check.beside],
    )
    if (decided.length === 0) return { isOpen: false, isTold: isOfAChild }
    const isReported = await carryOut(tx, found, check, status)
    return { isOpen: status === 'fine', isTold: isOfAChild || isReported }
  }

  /**
   * Only while it is still what was looked at: words that changed meanwhile wait for an answer of their own. So does a
   * file of which somebody said more meanwhile. `isBeside` when only what is beside it was looked at, because an admin
   * let the rest through. True when others can see it now.
   */
  return async (thing: Thing, check: Check, seen: Verdict, isBeside = false): Promise<boolean> => {
    const { isOpen, isTold } = await db.transaction(async (tx) => {
      await holdThing(tx, thing)
      return watched(tx, thing, now(), () => settle(tx, thing, check, { seen, isBeside }))
    })
    // Only then: each time, whatever AI failed at is tried again, and that only so often.
    if (isTold) wake()
    return isOpen
  }
}
