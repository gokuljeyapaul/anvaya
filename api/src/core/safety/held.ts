import type { PersonId, SafetyThing } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { besideOf, contentOf, holdThing, readThing } from './things'
import type { Thing } from './things'

export interface Held {
  id: string
  /** What it was before, for something that its author has disputed. */
  status: string
  author: PersonId | null
  /** What was put there last, and what others see now. They differ while a new name waits. */
  thing: Thing
  seen: Thing
  /** What was looked at, and what others see now. */
  content: string
  shown: string
  /** Nobody has looked at what is beside it now. */
  isBesideNew: boolean
}

/**
 * Holds a thing and its check. What was here before has no fingerprint, or no check at all. It gets one now, so the next
 * report is about the same.
 */
export async function holdCheck(tx: DatabasePort, linkSecret: string, what: SafetyThing): Promise<Held | null> {
  await holdThing(tx, what)
  const thing = await readThing(tx, what)
  const seen = await readThing(tx, what, 'shown')
  if (!thing || !seen) return null
  const beside = await besideOf(linkSecret, thing)
  const author = what.kind === 'person' ? what.id : thing.author
  await tx.query(
    `insert into safety_check (${what.kind}_id, author_id, content, beside, status, opened_at) values ($1, $2, $3, $5, 'fine', now())
     on conflict (${what.kind}_id) do update set content = excluded.content
       where safety_check.content = '' or (safety_check.status = 'fine' and $4)`,
    // A question never changes, but what was kept of older ones also had in it what somebody is called.
    [what.id, author, await contentOf(linkSecret, thing), (thing.besides ?? []).length > 0, beside],
  )
  const [check] = await tx.query<Pick<Held, 'id' | 'status' | 'author' | 'content' | 'isBesideNew'>>(
    `select id, case when status = 'disputed' then coalesce(disputed_from, status) else status end as status,
            author_id as author, content, beside <> $2 as "isBesideNew"
       from safety_check where ${what.kind}_id = $1 for update`,
    [what.id, beside],
  )
  if (!check) return null
  const { author: by } = check
  return {
    ...check,
    thing: { ...thing, author: by },
    seen: { ...seen, author: by },
    shown: await contentOf(linkSecret, seen),
  }
}

/** Also in what outlives the thing itself, and also once they take it back: they never decide about it. */
export async function rememberWhoReported(tx: DatabasePort, { id, thing }: Held, by: PersonId): Promise<void> {
  await tx.query(
    'update safety_check set reporters = array_append(reporters, $2) where id = $1 and not $2 = any(reporters)',
    [id, by],
  )
  await tx.query(
    'update admin_case set reported_by = array_append(reported_by, $2) where thing_id = $1 and not $2 = any(reported_by)',
    [thing.id, by],
  )
}
