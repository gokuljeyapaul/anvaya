import type { SafetyThing } from '@anvaya/shared'

/**
 * What people are called, or call something. Others can take their place, so none of these is closed for good because
 * somebody said so. The one list, for TypeScript and SQL.
 */
const NAMES: readonly SafetyThing['kind'][] = ['person', 'circle', 'thread', 'tag']

export const isName = ({ kind }: Pick<SafetyThing, 'kind'>) => NAMES.includes(kind)

/** The same as SQL, of a column that says what kind of thing it is. */
export const isNameKind = (kind: string) => `${kind} in (${NAMES.map((name) => `'${name}'`).join(', ')})`
