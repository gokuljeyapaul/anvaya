import type { SafetyCategory } from '@anvaya/shared'
import { decidedByAdmin } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import type { TellAdmins } from '../admins'
import { NOT_INTIMATE_UP_TO } from './rules'
import type { Thing, Which } from './things'

/** One false report would otherwise take somebody's name away in all their circles. */
export const isName = ({ kind }: Which) => kind === 'person' || kind === 'circle'

/**
 * Why reports keep something closed, as it was when they reported it. Two people always do. So does one who says that a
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
  const [said] = await tx.query<{ people: number; isIntimate: boolean }>(
    `select count(*)::int as people, coalesce(bool_or(category = $3), false) as "isIntimate"
       from report join safety_check looked on looked.id = report.check_id
      where looked.${thing.kind}_id = $1 and report.content = $2`,
    [thing.id, content, 'intimate' satisfies SafetyCategory],
  )
  if (!said) return null
  if (said.people > 1) return 'two'
  if (!said.isIntimate || isName(thing)) return null
  return thing.files.length > 0 ? 'intimate' : 'look'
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
  const [serious] = await tx.query<{ about: SafetyCategory }>(
    `select category as about from report join safety_check looked on looked.id = report.check_id
      where looked.${thing.kind}_id = $1 and report.content = $2 and category in ('child_sexual', 'intimate')
      order by category = 'child_sexual' desc limit 1`,
    [thing.id, content],
  )
  if (!serious) return
  await tellAdmins(tx, { ...thing, content, ...serious }, serious.about === 'child_sexual' ? 'child' : 'reported')
}
