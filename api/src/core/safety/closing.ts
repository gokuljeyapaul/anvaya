import { decidedByAdmin } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { NOT_INTIMATE_UP_TO } from './rules'
import type { Thing, Which } from './things'

/** One false report would otherwise take somebody's name away in all their circles. */
export const isName = ({ kind }: Which) => kind === 'person' || kind === 'circle'

/**
 * What was said of it as it is now. What is about a picture stays true for as long as that is in it, whatever the words
 * beside it say.
 */
async function reportsOf(tx: DatabasePort, { kind, id, files }: Thing, content: string) {
  const [said] = await tx.query<{ people: number; isIntimate: boolean; isOfAChild: boolean }>(
    `select count(*)::int as people, coalesce(bool_or(category = 'intimate'), false) as "isIntimate",
            coalesce(bool_or(category = 'child_sexual'), false) as "isOfAChild"
       from report join safety_check looked on looked.id = report.check_id
      where looked.${kind}_id = $1
        and (report.content = $2 or (category in ('intimate', 'child_sexual') and report.paths && $3::text[]))`,
    [id, content, files.map(({ path }) => path)],
  )
  if (!said) throw new Error('Counting gave no answer')
  return said
}

/** Whether two said so of a name or a picture, or one of anything else. */
export async function isOfAChild(tx: DatabasePort, thing: Thing, content: string): Promise<boolean> {
  const said = await reportsOf(tx, thing, content)
  return said.isOfAChild && (said.people > 1 || !isName(thing))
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

/** Once it was found fine. */
export async function staysClosed(tx: DatabasePort, thing: Thing, content: string, intimate: number): Promise<boolean> {
  const why = await reasonToClose(tx, thing, content)
  return why === 'look' ? intimate > NOT_INTIMATE_UP_TO : why !== null
}

/** Only what somebody said is serious goes to an admin, as this case. The rest waits for its author. */
export async function tellOfReports(
  tx: DatabasePort,
  tellAdmins: TellAdmins,
  thing: Thing,
  content: string,
): Promise<string | null> {
  const said = await reportsOf(tx, thing, content)
  if (said.isOfAChild) return tellAdmins(tx, { ...thing, content, about: 'child_sexual' }, 'child')
  return said.isIntimate ? tellAdmins(tx, { ...thing, content, about: 'intimate' }, 'reported') : null
}
