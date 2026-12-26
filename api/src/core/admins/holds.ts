import type { DatabasePort } from '../../integrations/ports'
import type { Checking } from '../safety'
import type { Case } from './case'

type Everywhere = Checking['everywhere']

/** The same file may be in another case about this thing, where a no still stands. */
async function withoutNo(tx: DatabasePort, thingId: string, paths: string[]): Promise<string[]> {
  const closed = await tx.query<{ path: string }>(
    `select path from admin_case join child_case on child_case.id = child_case_id, unnest(paths) path
      where admin_case.thing_id = $1 and said_no_at is not null`,
    [thingId],
  )
  return paths.filter((one) => !closed.some(({ path }) => path === one))
}

/** A child case that its author has changed the words of since. */
export interface Older {
  content: string
  childCaseId: string | null
}

/**
 * What an admin's answer means for every copy of a file. Each hold belongs to who closed it and why, and only the answer
 * to that takes it away: what was said about a child hangs on the thing, and an order on its own case. Both can close
 * the same file, side by side.
 */
export function createHolds({ open, close }: Everywhere) {
  /** The files are those it had then: its author may have changed or deleted it since. A no is for older ones too. */
  async function answerAboutAChild(
    tx: DatabasePort,
    { what, childCaseId }: Case,
    decision: 'open' | 'closed',
    older: Older[],
  ): Promise<void> {
    const [kept] = await tx.query<{ paths: string[] }>(
      `select coalesce(array_agg(distinct path), '{}') as paths from child_case, unnest(paths) path where id = any($1::uuid[])`,
      [[childCaseId, ...(decision === 'closed' ? older.map((one) => one.childCaseId) : [])]],
    )
    const paths = kept?.paths ?? []
    if (decision === 'closed') await close(paths, what.id, 'child_sexual', tx)
    else await open(await withoutNo(tx, what.id, paths), what.id, 'child_sexual', tx)
  }

  async function answerAnOrder(tx: DatabasePort, { id }: Case, decision: 'open' | 'closed'): Promise<void> {
    const held = await tx.query<{ path: string }>('select path from closed_file where because_of = $1', [id])
    const paths = held.map(({ path }) => path)
    await (decision === 'open' ? open : close)(paths, id, null, tx)
  }

  return {
    /** Also when it had an order: that stays until the case is decided once more, about the order. */
    async decide(tx: DatabasePort, held: Case, decision: 'open' | 'closed', older: Older[]): Promise<void> {
      if (held.why === 'child') await answerAboutAChild(tx, held, decision, older)
      if (held.why === 'order') await answerAnOrder(tx, held, decision)
    },
    takeOrder: (tx: DatabasePort, caseId: string, paths: string[]) => close([...new Set(paths)], caseId, null, tx),
  }
}
