type Queue = 'event' | 'story' | 'letter' | 'reading'

/** Whoever has waited longest comes first, as SQL over `served`. */
export const WAITED_LONGEST = 'served.at nulls first'

/** To join, as SQL. `person` is whose work it is, or null for nobody's. */
export const lastServed = (person: string, queue: Queue) =>
  `left join served on served.person_id = ${person} and served.queue = '${queue}'`

/**
 * Notes that it is somebody else's turn now, as SQL for a `with`. Expects `next` with one row and its `person`. One
 * person with a thousand things to do so never holds up the others.
 */
export const noteServed = (queue: Queue) =>
  `noted as (insert into served (person_id, queue, at)
     select person, '${queue}', clock_timestamp() from next where person is not null
     on conflict (person_id, queue) do update set at = excluded.at)`
