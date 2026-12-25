import type { SafetyCategory } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { NOT_INTIMATE_UP_TO } from './rules'
import type { Thing, Which } from './things'

/** One false report would otherwise take somebody's name away in all their circles. */
export const isName = ({ kind }: Which) => kind === 'person' || kind === 'circle'

/**
 * Why reports keep something closed, as it was when they reported it. Two people always do. So does one who says that a
 * picture, a film or a voice is intimate, because what the look missed there it would miss again. With words alone, the
 * look decides: `look` means that it has to see them. `for_admin` never comes from here, because nothing here ends it.
 */
export async function reasonToClose(
  tx: DatabasePort,
  thing: Thing,
  content: string,
): Promise<'two' | 'intimate' | 'look' | null> {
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
