export type Param = `$${number}`

/** Whoever is looking, as SQL: a parameter of the query, or a column of it. */
export type Viewer = Param | 'other.id' | 'memory.owner_id'
