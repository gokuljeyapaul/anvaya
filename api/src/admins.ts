import { PersonId } from '@anvaya/shared'
import { settingOr } from './choices'
import type { Settings } from './choices'

/** Closing something for good takes one and the other, so with more it would say less. */
const MOST = 2

/**
 * The ids of their accounts, with a comma between them. `none`, and anything badly written, is nobody. The release says
 * so when that happens, and families go on.
 */
export function adminsIn(settings: Settings): PersonId[] {
  const ids = settingOr(settings, 'ADMINS', 'none').split(',')
  const named = ids.flatMap((id) => PersonId.safeParse(id.trim().toLowerCase()).data ?? [])
  const isWellWritten = named.length === ids.length && new Set(named).size === ids.length && ids.length <= MOST
  return isWellWritten ? named : []
}
