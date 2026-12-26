import { decidedByAdmin } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { createClosedFiles } from './closed-files'
import { NOT_INTIMATE_UP_TO } from './rules'
import type { Thing, Which } from './things'

/** One false report would otherwise take somebody's name away in all their circles. */
export const isName = ({ kind }: Which) => kind === 'person' || kind === 'circle' || kind === 'thread'

/**
 * What was said of it as it is now. That it is about a child counts only since an admin last let exactly this through.
 * What is about a picture stays true for as long as that is in it, whatever the words beside it say.
 */
async function reportsOf(tx: DatabasePort, { kind, id, files }: Thing, content: string) {
  const [said] = await tx.query<{ people: number; isIntimate: boolean; ofAChild: number }>(
    `select count(*)::int as people, coalesce(bool_or(category = 'intimate'), false) as "isIntimate",
            count(*) filter (where category = 'child_sexual' and reported_at > coalesce(
              (select let_through_at from admin_case where thing_id = $1 and content = $2), '-infinity'))::int as "ofAChild"
       from report join safety_check looked on looked.id = report.check_id
      where looked.${kind}_id = $1
        and (report.content = $2 or (category in ('intimate', 'child_sexual') and report.paths && $3::text[]))`,
    [id, content, files.map(({ path }) => path)],
  )
  if (!said) throw new Error('Counting gave no answer')
  return said
}

/** How many said so, once that is enough: with another report for a name or a picture, or alone for anything else. */
export async function sayItIsOfAChild(tx: DatabasePort, thing: Thing, content: string): Promise<number> {
  const said = await reportsOf(tx, thing, content)
  return said.people > 1 || !isName(thing) ? said.ofAChild : 0
}

/**
 * Why reports keep something closed. Two people always do. So does one who says that a
 * picture, a film or a voice is intimate, because what the look missed there it would miss again. With words alone, the
 * look decides: `look` means that it has to see them. `for_admin` never comes from here, because nothing here ends it.
 * What an admin decided about exactly this counts for more than any of it.
 */
export async function reasonToClose(
  tx: DatabasePort,
  thing: Thing,
  content: string,
): Promise<'admin' | 'two' | 'intimate' | 'look' | null> {
  const decided = await decidedByAdmin(tx, thing.id, content)
  if (decided !== null) return decided === 'closed' ? 'admin' : null
  const said = await reportsOf(tx, thing, content)
  if (said.people > 1) return 'two'
  if (!said.isIntimate || isName(thing)) return null
  return thing.files.length > 0 ? 'intimate' : 'look'
}

/** An admin let exactly this through, and nothing else closes a file that is in it. */
export async function isLetThrough(tx: DatabasePort, thing: Thing, content: string): Promise<boolean> {
  if ((await decidedByAdmin(tx, thing.id, content)) !== 'open') return false
  const paths = thing.files.map(({ path }) => path)
  return !(await createClosedFiles(tx).isClosedBesides(paths, thing))
}

/** Once it was found fine. */
export async function staysClosed(tx: DatabasePort, thing: Thing, content: string, intimate: number): Promise<boolean> {
  const why = await reasonToClose(tx, thing, content)
  return why === 'look' ? intimate > NOT_INTIMATE_UP_TO : why !== null
}

/** Only what somebody said is serious goes to an admin. The rest waits for its author. */
export async function tellOfReports(
  tx: DatabasePort,
  tellAdmins: TellAdmins,
  thing: Thing,
  content: string,
): Promise<void> {
  const said = await reportsOf(tx, thing, content)
  if (said.ofAChild > 0) await tellAdmins(tx, { ...thing, content, about: 'child_sexual' }, 'child')
  else if (said.isIntimate) await tellAdmins(tx, { ...thing, content, about: 'intimate' }, 'reported')
}
