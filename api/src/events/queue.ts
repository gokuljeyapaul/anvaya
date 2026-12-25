import type { DatabasePort } from '../integrations/ports'

export type EventKind = 'media_arrived' | 'account_closed'

export interface HappenedEvent {
  id: string
  kind: EventKind
  thingId: string
  attempts: number
}

/** How long to wait after each failure, in minutes. After the last one there are no more tries. */
const WAITS = [1, 5, 30, 120]
const MOST_ATTEMPTS = WAITS.length + 1
/** Longer than handling any event takes. After this, whoever took it must have been interrupted. */
const LONGEST = `interval '15 minutes'`

/** Part of the caller's transaction, so the event and the thing itself are saved together or not at all. */
export async function saveEvent(tx: DatabasePort, kind: EventKind, thingId: string): Promise<void> {
  await tx.query('insert into event (kind, thing_id) values ($1, $2)', [kind, thingId])
}

/** Takes the oldest that is due. Two workers never take the same one. */
export async function takeEvent(db: DatabasePort): Promise<HappenedEvent | null> {
  const [event] = await db.query<HappenedEvent>(
    `update event set attempts = attempts + 1, next_try_at = now() + ${LONGEST}
      where id = (
        select id from event where set_aside_at is null and next_try_at <= now()
         order by id limit 1 for update skip locked)
     returning id::text, kind, thing_id as "thingId", attempts`,
  )
  return event ?? null
}

/** One that keeps interrupting its worker would otherwise come back for ever. Gives back their kinds. */
export async function setAsideStuck(db: DatabasePort): Promise<EventKind[]> {
  const stuck = await db.query<{ kind: EventKind }>(
    `update event set set_aside_at = now()
      where set_aside_at is null and next_try_at <= now() and attempts >= $1 returning kind`,
    [MOST_ATTEMPTS],
  )
  return stuck.map(({ kind }) => kind)
}

export async function finishEvent(db: DatabasePort, { id }: HappenedEvent): Promise<void> {
  await db.query('delete from event where id = $1', [id])
}

/** True when that was the last try. The event is kept, but nobody works on it any more. */
export async function retryEvent(db: DatabasePort, { id, attempts }: HappenedEvent): Promise<boolean> {
  const wait = WAITS[attempts - 1]
  if (wait === undefined) await db.query('update event set set_aside_at = now() where id = $1', [id])
  else {
    await db.query(`update event set next_try_at = now() + $2::int * interval '1 minute' where id = $1`, [id, wait])
  }
  return wait === undefined
}
