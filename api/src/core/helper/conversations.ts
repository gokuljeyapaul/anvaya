import type { CircleId, HelperConversationId, Language, MediaId, PendingId, PersonId } from '@anvaya/shared'
import { hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'

export type Kind = 'question' | 'letter'

/** What the conversation is waiting for. */
export type State =
  /** With a kind once they said what to send but not to whom. */
  | { step: 'words'; kind: Kind | null }
  | { step: 'choice'; kind: Kind; offered: PersonId[] }
  | { step: 'recording'; kind: Kind; to: PersonId; circleId: CircleId }
  | Waiting

/** A message that goes after a yes. */
export interface Waiting {
  step: 'yes'
  kind: Kind
  to: PersonId
  circleId: CircleId
  recordingId: MediaId
  pendingId: PendingId
}

export interface Conversation {
  id: HelperConversationId
  personId: PersonId
  language: Language
  state: State
}

interface Row {
  id: HelperConversationId
  personId: PersonId
  language: Language
  step: State['step']
  kind: Kind | null
  offered: PersonId[]
  to: PersonId | null
  circleId: CircleId | null
  recordingId: MediaId | null
  pendingId: PendingId | null
}

/** Nothing to send any more. */
export const NOTHING_WANTED: State = { step: 'words', kind: null }

/** Any other conversation on this phone ends. What waited in it is forgotten. */
export async function open(
  tx: DatabasePort,
  { personId, sessionToken, endsAt }: { personId: PersonId; sessionToken: string; endsAt: Date },
): Promise<HelperConversationId> {
  const session = await hashToken(sessionToken)
  await tx.query('delete from helper_conversation where session_hash = $1', [session])
  const [opened] = await tx.query<{ id: HelperConversationId }>(
    `insert into helper_conversation (person_id, session_hash, ends_at) values ($1, $2, $3)
     on conflict (session_hash) do update
       set id = excluded.id, person_id = excluded.person_id, ends_at = excluded.ends_at, step = 'words', kind = null,
           offered = '{}', to_id = null, circle_id = null, recording_id = null, pending_id = null
     returning id`,
    [personId, session, endsAt.toISOString()],
  )
  if (!opened) throw new Error('An insert returned no id')
  return opened.id
}

/** Null when it has ended, or belongs to somebody else or another phone. */
export async function find(
  db: DatabasePort,
  {
    id,
    personId,
    sessionToken,
    now,
  }: { id: HelperConversationId; personId: PersonId; sessionToken: string; now: Date },
): Promise<Conversation | null> {
  const [row] = await db.query<Row>(
    `select talk.id, talk.person_id as "personId", person.language, step, kind, offered, to_id as "to",
            circle_id as "circleId", recording_id as "recordingId", pending_id as "pendingId"
       from helper_conversation talk join person on person.id = talk.person_id
      where talk.id = $1 and talk.person_id = $2 and session_hash = $3 and ends_at > $4::timestamptz`,
    [id, personId, await hashToken(sessionToken), now.toISOString()],
  )
  return row ? { id: row.id, personId: row.personId, language: row.language, state: stateOf(row) } : null
}

function stateOf(row: Row): State {
  const { step, kind, offered, to, circleId, recordingId, pendingId } = row
  if (step === 'choice' && kind) return { step, kind, offered }
  if (kind && to && circleId) {
    if (step === 'recording') return { step, kind, to, circleId }
    if (step === 'yes' && recordingId && pendingId) return { step, kind, to, circleId, recordingId, pendingId }
  }
  return { step: 'words', kind }
}

/**
 * False when it has ended or moved on since `talk` was read, and then nothing changes. So of two yeses at the same
 * moment, only one can take the message.
 */
export async function moveOn(db: DatabasePort, talk: Conversation, next: State): Promise<boolean> {
  const { step, kind, offered, to, circleId, recordingId, pendingId } = { ...NOTHING, ...next }
  const before = { ...NOTHING, ...talk.state }
  const moved = await db.query(
    `update helper_conversation
        set step = $4, kind = $5, offered = $6::uuid[], to_id = $7, circle_id = $8, recording_id = $9, pending_id = $10
      where id = $1 and step = $2 and pending_id is not distinct from $3::uuid returning 1`,
    [talk.id, before.step, before.pendingId, step, kind, offered, to, circleId, recordingId, pendingId],
  )
  return moved.length > 0
}
const NOTHING = { offered: [], to: null, circleId: null, recordingId: null, pendingId: null }

export async function end(db: DatabasePort, id: HelperConversationId): Promise<void> {
  await db.query('delete from helper_conversation where id = $1', [id])
}

/** They signed out on this phone. */
export async function endOnPhone(db: DatabasePort, sessionToken: string): Promise<void> {
  await db.query('delete from helper_conversation where session_hash = $1', [await hashToken(sessionToken)])
}

/** Whatever is over, whether or not anybody ended it. */
export async function clearEnded(db: DatabasePort, now: Date): Promise<void> {
  await db.query('delete from helper_conversation where ends_at <= $1::timestamptz', [now.toISOString()])
}

/** For an account that closes, or somebody who no longer allows AI. */
export async function forgetConversationsOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from helper_conversation where person_id = $1', [personId])
}
