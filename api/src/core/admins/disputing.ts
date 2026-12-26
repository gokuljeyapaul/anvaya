import type { AdminCase, PersonId, SafetyThing } from '@anvaya/shared'
import { isAfterANo } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import { besideOf, contentOf, holdThing, keepForThePolice, readThing } from '../safety'
import type { Thing } from '../safety'
import type { TellAdmins } from './opening'

const MOST_DISPUTES = 2
/** What waits only for an admin has a status of its own, and its author gets it out of that by nothing they do. */
const DISPUTED = `case when status = 'for_admin' then status else 'disputed' end`
/** Nobody looks at these, or somebody is about to. */
const NOTHING_TO_ASK = ['checking', 'waiting', 'too_long', 'taken_back', 'disputed', 'fine']

interface Held {
  id: string
  status: string
  content: string
  about: AdminCase['about']
}

interface Needs {
  linkSecret: string
  tellAdmins: TellAdmins
}

export async function disputeOnce(
  tx: DatabasePort,
  { linkSecret, tellAdmins }: Needs,
  author: PersonId,
  what: SafetyThing,
): Promise<'disputed' | 'nothing_new' | 'not_found'> {
  await holdThing(tx, what)
  const [check] = await tx.query<Held>(
    `select id, status, content, about from safety_check where ${what.kind}_id = $1 and author_id = $2 for update`,
    [what.id, author],
  )
  const thing = check && (await readThing(tx, what))
  if (!thing) return 'not_found'
  if (NOTHING_TO_ASK.includes(check.status)) return 'nothing_new'
  const isOfAChild = await isAfterANo(tx, what.id)
  const content = isOfAChild ? await contentOf(linkSecret, thing) : check.content
  // Asked first, so that repeating it doesn't make an admin look again.
  if (!(await mayDispute(tx, what.id, content))) return 'nothing_new'
  const caseId = isOfAChild
    ? await askOfToday(tx, { linkSecret, tellAdmins }, { ...thing, author }, { ...check, content })
    : await tellAdmins(tx, { ...thing, author, content, about: check.about }, 'disputed')
  const [disputed] = await tx.query<Pick<AdminCase, 'decision'>>(
    'update admin_case set disputes = disputes + 1, is_disputed = true where id = $1 returning decision',
    [caseId],
  )
  await tx.query(`update safety_check set status = ${DISPUTED}, disputed_from = status where id = $1`, [check.id])
  if (disputed && disputed.decision !== 'waiting') await tellAdmins.again(tx, caseId)
  return 'disputed'
}

/**
 * Only a yes about a child ends a no about one. So an admin is asked that of what the thing says today, and it is kept
 * like all that they are asked so. Nobody has looked at it since the no.
 */
async function askOfToday(
  tx: DatabasePort,
  { linkSecret, tellAdmins }: Needs,
  thing: Thing,
  { id, content }: Held,
): Promise<string> {
  await keepForThePolice(tx, thing)
  await tx.query('update safety_check set content = $2, beside = $3 where id = $1', [
    id,
    content,
    await besideOf(linkSecret, thing),
  ])
  return tellAdmins(tx, { ...thing, content, about: 'child_sexual' }, 'child')
}

/** Once and once more, and not while an admin hasn't answered the last time. */
async function mayDispute(tx: DatabasePort, thingId: string, content: string): Promise<boolean> {
  const over = await tx.query(
    `select 1 from (select disputes, is_disputed and decision = 'waiting' as waits
                      from admin_case where thing_id = $1 and content = $2 for update) before
      where waits or disputes >= $3`,
    [thingId, content, MOST_DISPUTES],
  )
  return over.length === 0
}
