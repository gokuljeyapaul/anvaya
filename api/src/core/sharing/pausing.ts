import type { PersonId } from '@anvaya/shared'
import { noteWhenItOpens } from '../../access/opened'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { AFTER_THE_WAIT } from './waiting'

type Kind = 'post' | 'memory' | 'letter' | 'turn'
interface Waits {
  kind: Kind
  id: string
}

/** Whose it is, and what says when it opens, as SQL. */
const WAITING: Record<Kind, { author: string; table: string; id: string; opens: string }> = {
  post: { author: 'author_id', table: 'post_circle', id: 'post_id', opens: 'shared_at' },
  memory: { author: 'owner_id', table: 'memory_circle', id: 'memory_id', opens: 'shared_at' },
  letter: { author: 'from_id', table: 'letter', id: 'id', opens: 'opens_at' },
  turn: { author: 'author_id', table: 'turn', id: 'id', opens: 'opens_at' },
}
const KINDS = Object.keys(WAITING) as Kind[]

/** Holds everything of theirs that nobody else can see yet. Comes after the person, and before any case. */
export async function holdWaitsOf(tx: DatabasePort, person: PersonId): Promise<Waits[]> {
  const held: Waits[] = []
  for (const kind of KINDS) {
    const { author, table, id, opens } = WAITING[kind]
    const theirs = `${kind}.id in (select ${table}.${id} from ${table} where ${table}.${opens} > now())
      and ${kind}.${author} = $1`
    if (kind === 'turn') {
      await tx.query(
        `select 1 from thread where id in (select thread_id from turn where ${theirs}) order by id for no key update`,
        [person],
      )
    }
    const found = await tx.query<{ id: string }>(
      `select id from ${kind} where ${theirs} order by id for no key update`,
      [person],
    )
    held.push(...found.map((one) => ({ kind, id: one.id })))
  }
  return held
}

/** An admin has closed their account for now. They can't stop what waits any more, so it opens for nobody. */
export const pauseWaits = (tx: DatabasePort, held: Waits[]) => setOpening(tx, held, `'infinity'`, null)

/** It is open again. The wait begins anew, so they can still stop it. */
export async function goOnWaiting(tx: DatabasePort, held: Waits[], minutes: number): Promise<void> {
  await setOpening(tx, held, AFTER_THE_WAIT('$2'), minutes)
  // A letter that was to land sooner would arrive with a time at which its reader had nothing.
  await tx.query(
    `update letter_delivery set lands_at = greatest(lands_at, opens_at), lands_on = greatest(lands_on,
            (opens_at at time zone coalesce((select time_zone from person where id = person_id), 'UTC'))::date)
       from letter where letter.id = letter_id and letter_id = any($1::uuid[])`,
    [held.flatMap(({ kind, id }) => (kind === 'letter' ? [id] : []))],
  )
}

async function setOpening(tx: DatabasePort, held: Waits[], to: string, minutes: number | null): Promise<void> {
  // One of them may open before this change ends, so whoever saw it for that moment hears that it has gone.
  await whileWatched(tx, held, async () => {
    for (const kind of KINDS) {
      const { table, id, opens } = WAITING[kind]
      const ids = held.flatMap((one) => (one.kind === kind ? [one.id] : []))
      if (ids.length === 0) continue
      await tx.query(
        `update ${table} set ${opens} = ${to} where ${id} = any($1::uuid[]) and ${opens} > now()`,
        minutes === null ? [ids] : [ids, minutes],
      )
    }
  })
  for (const one of held) await noteWhenItOpens(tx, one)
}
