import type { Transcript, TurnId, Understanding } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import type { JobStatus } from './queue'

export interface ReadAloud {
  text: string
  path: string
}

/** What AI made from a turn, by kind. */
interface Results {
  transcript: Transcript
  translation: Understanding['translation']
  suggestions: Pick<Understanding, 'wordsWorthKeeping' | 'nextQuestion'>
  read_aloud: ReadAloud
}

export async function saveResult<K extends keyof Results>(
  db: DatabasePort,
  turnId: TurnId,
  kind: K,
  content: Results[K],
): Promise<void> {
  await db.query(
    `insert into derived (turn_id, kind, content) values ($1, $2, $3::jsonb)
     on conflict (turn_id, kind) do update set content = excluded.content, created_at = now()`,
    [turnId, kind, JSON.stringify(content)],
  )
}

export async function readResults(db: DatabasePort, turnId: TurnId): Promise<Partial<Results>> {
  const rows = await db.query<{ kind: string; content: unknown }>(
    'select kind, content from derived where turn_id = $1',
    [turnId],
  )
  return Object.fromEntries(rows.map(({ kind, content }) => [kind, content]))
}

/** Null when nothing was asked of AI, which is what happens without permission. */
export async function understandingOf(db: DatabasePort, turnId: TurnId): Promise<Understanding | null> {
  const jobs = await db.query<{ status: JobStatus }>('select status from job where turn_id = $1', [turnId])
  if (jobs.length === 0) return null

  const { transcript, translation, suggestions } = await readResults(db, turnId)
  return {
    status: overall(new Set(jobs.map((job) => job.status))),
    transcript: transcript ?? null,
    translation: translation ?? [],
    wordsWorthKeeping: suggestions?.wordsWorthKeeping ?? [],
    nextQuestion: suggestions?.nextQuestion ?? null,
  }
}

function overall(statuses: ReadonlySet<JobStatus>): Understanding['status'] {
  if (statuses.has('failed')) return 'failed'
  if (statuses.has('daily_limit')) return 'daily_limit'
  return statuses.has('waiting') || statuses.has('running') ? 'waiting' : 'ready'
}
