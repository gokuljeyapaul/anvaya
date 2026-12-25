import type { DatabasePort, EmailFailed } from '../integrations/ports'
import { lastServed, noteServed, WAITED_LONGEST } from '../served'

export type EventKind =
  'media_arrived' | 'account_closed' | 'letter_landed' | 'invited' | 'something_left' | 'case_waits'

export interface HappenedEvent {
  id: string
  kind: EventKind
  thingId: string
  attempts: number
}

/** How long to wait after each failure, in minutes. After the last one there are no more tries. */
const WAITS = [1, 5, 30, 120]
const MOST_ATTEMPTS = WAITS.length + 1
/** Someone was promised that their login goes, so that is never given up on. It is tried twice a day from then on. */
const NEVER_GIVEN_UP: EventKind[] = ['account_closed']
const HALF_A_DAY = 12 * 60
/** Asking costs nothing, and an email should not be much later than it has to be. */
const UNTIL_ALLOWED = 60
/** Longer than handling any event takes. After this, whoever took it must have been interrupted. */
const LONGEST = `interval '15 minutes'`

/** Part of the caller's transaction, so the event and the thing itself are saved together or not at all. */
export async function saveEvent(tx: DatabasePort, kind: EventKind, thingId: string): Promise<void> {
  await tx.query('insert into event (kind, thing_id) values ($1, $2)', [kind, thingId])
}

/** Whether something like this has happened and is still being worked on. */
export async function isUnderWay(db: DatabasePort, kind: EventKind, thingId: string): Promise<boolean> {
  return (await db.query('select 1 from event where kind = $1 and thing_id = $2', [kind, thingId])).length > 0
}

/** A file is somebody's, and takes a while. Everything else is quick, and goes first. */
const WHOSE = `media.owner_id`

/** Takes the oldest that is due, of each person in turn. Two workers never take the same one. */
export async function takeEvent(db: DatabasePort): Promise<HappenedEvent | null> {
  const [event] = await db.query<HappenedEvent>(
    `with next as (
       select event.id, ${WHOSE} as person from event
         left join media on event.kind = 'media_arrived' and media.id = event.thing_id
         ${lastServed(WHOSE, 'event')}
        where set_aside_at is null and next_try_at <= now()
        order by ${WAITED_LONGEST}, event.id limit 1 for update of event skip locked),
     ${noteServed('event')}
     update event set attempts = attempts + 1, next_try_at = now() + ${LONGEST}
       from next where event.id = next.id
     returning event.id::text, kind, thing_id as "thingId", attempts`,
  )
  return event ?? null
}

/** One that keeps interrupting its worker would otherwise come back for ever. Gives back their kinds. */
export async function setAsideStuck(db: DatabasePort): Promise<EventKind[]> {
  const stuck = await db.query<{ kind: EventKind }>(
    `update event set set_aside_at = now()
      where set_aside_at is null and next_try_at <= now() and attempts >= $1 and kind <> all ($2) returning kind`,
    [MOST_ATTEMPTS, NEVER_GIVEN_UP],
  )
  return stuck.map(({ kind }) => kind)
}

export async function finishEvent(db: DatabasePort, { id }: HappenedEvent): Promise<void> {
  await db.query('delete from event where id = $1', [id])
}

/** True when that was the last try. The event is kept, but nobody works on it any more. */
export async function retryEvent(
  db: DatabasePort,
  { id, kind, attempts }: HappenedEvent,
  next: EmailFailed['next'],
): Promise<boolean> {
  if (next === 'wait_for_allowance') {
    // That was no try of its own, so it never becomes the last.
    await db.query(
      `update event set attempts = attempts - 1, next_try_at = now() + $2::int * interval '1 minute' where id = $1`,
      [id, UNTIL_ALLOWED],
    )
    return false
  }
  const wait =
    next === 'give_up' ? undefined : (WAITS[attempts - 1] ?? (NEVER_GIVEN_UP.includes(kind) ? HALF_A_DAY : undefined))
  if (wait === undefined) await db.query('update event set set_aside_at = now() where id = $1', [id])
  else {
    await db.query(`update event set next_try_at = now() + $2::int * interval '1 minute' where id = $1`, [id, wait])
  }
  return wait === undefined
}
