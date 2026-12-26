import type { DatabasePort } from '../../integrations/ports'
import { OLD_WORDS_GO } from './looks'
import { OLD_DAYS_GO } from './money'
import type { Which } from './things'

/** As SQL: nobody has said yet how it is. */
export const PENDING = `status in ('checking', 'waiting', 'too_long')`
/** Whoever is looking has stopped halfway by then. */
export const LONGEST_LOOK = '2 minutes'

/** Nobody else takes the same one meanwhile, so this always ends. One statement does it all, because every minute asks. */
export const takeDue = (db: DatabasePort) =>
  db.query<Which | { kind: 'left'; id: string }>(
    `with gone as (${OLD_DAYS_GO}), forgotten as (${OLD_WORDS_GO}),
     due as (
       update safety_check set next_try_at = now() + $1::interval
        where id = any(array(select id from safety_check where ${PENDING} and next_try_at <= now()
                              order by closed_since, id limit 3 for update skip locked))
       returning kind, thing_id as id, closed_since),
     gone_too as (
       update safety_left set next_try_at = now() + interval '1 hour'
        where id = (select id from safety_left where next_try_at <= now() order by left_at, id limit 1 for update skip locked)
       returning id)
     select kind, id from (select * from due union all select 'left', id, null from gone_too) one
      order by closed_since, id`,
    [LONGEST_LOOK],
  )
