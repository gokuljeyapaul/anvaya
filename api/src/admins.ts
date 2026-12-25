import { PersonId } from '@anvaya/shared'
import { settingOr, WrongSetting } from './choices'
import type { Settings } from './choices'

const NAME = 'ADMINS'
/** Closing something for good takes one and the other, so with more it would say less. */
const MOST = 2

/** The ids of their accounts, with a comma between them. Never says what was there, because it names people. */
export function adminsIn(settings: Settings): PersonId[] {
  const value = settingOr(settings, NAME, '')
  if (value.trim() === '') return []
  const ids = value.split(',').map((id) => PersonId.safeParse(id.trim()))
  const named = ids.flatMap(({ data }) => data ?? [])
  if (named.length === ids.length && new Set(named).size === ids.length && ids.length <= MOST) return named
  const problem = 'must be the ids of one or two accounts, with a comma between them.'
  throw new WrongSetting(NAME, '', problem, `${NAME} ${problem}`)
}
