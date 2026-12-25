export type Param = `$${number}`

/** Who is looking, in SQL: a parameter, or the owner of the `memory` that the query is about. */
export type Viewer = Param | 'memory.owner_id'
