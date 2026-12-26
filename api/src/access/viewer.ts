export type Param = `$${number}`

/** Whoever is looking, as SQL: a parameter of the query, or a column of what it is about. */
export type Viewer = Param | 'memory.owner_id' | 'other.id' | 'child.guardian_id' | 'watcher.id'
