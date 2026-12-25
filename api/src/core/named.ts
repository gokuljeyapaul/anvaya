/** SQL that says who somebody is, as `Named` in the contract. Takes the name that a row of `person` has in the query. */
export const named = (person: string) => `json_build_object('personId', ${person}.id, 'name', ${person}.name)`
