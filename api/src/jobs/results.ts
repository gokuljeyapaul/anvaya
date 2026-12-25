import type { Scene, Transcript, TurnId, Understanding } from '@anvaya/shared'
import type { DatabasePort, Judgement } from '../integrations/ports'
import type { JobStatus } from './queue'

export interface ReadAloud {
  text: string
  path: string
}

/** Saved before the words are spelled, so a failed spelling never means paying for the reading again. */
export interface Suggested {
  wordsWorthKeeping: { word: number; meaning: string; spelling: string | null }[]
  nextQuestion: string | null
}

/** What AI made from a turn, by kind. */
interface Results {
  transcript: Transcript
  translation: Understanding['translation']
  suggestions: Suggested
  read_aloud: ReadAloud
  judgement: Judgement
  scenes: Scene[]
}

/** False when the turn was deleted while AI was working on it. */
export async function saveResult<K extends keyof Results>(
  db: DatabasePort,
  turnId: TurnId,
  kind: K,
  content: Results[K],
): Promise<boolean> {
  const saved = await db.query(
    `insert into derived (turn_id, kind, content)
     select id, $2, $3::jsonb from turn where id = $1 for key share
     on conflict (turn_id, kind) do update set content = excluded.content, created_at = now()
     returning 1`,
    [turnId, kind, JSON.stringify(content)],
  )
  return saved.length === 1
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
  // The theatre is an extra: if it fails, the story is still understood.
  const jobs = await db.query<{ status: JobStatus }>(`select status from job where turn_id = $1 and kind <> 'direct'`, [
    turnId,
  ])
  if (jobs.length === 0) return null

  const { transcript, translation, suggestions } = await readResults(db, turnId)
  return {
    status: overall(new Set(jobs.map((job) => job.status))),
    transcript: transcript ?? null,
    translation: translation ?? [],
    // Until a word is spelled, it is shown in its own letters.
    wordsWorthKeeping: (suggestions?.wordsWorthKeeping ?? []).map(({ word, meaning, spelling }) => ({
      word,
      meaning,
      spelling: spelling ?? transcript?.words[word]?.text ?? '',
    })),
    nextQuestion: suggestions?.nextQuestion ?? null,
  }
}

/** Null while the theatre is still to come. Empty when there is no show to offer. */
export async function scenesFor(db: DatabasePort, turnId: TurnId): Promise<Scene[] | null> {
  const { scenes } = await readResults(db, turnId)
  if (scenes) return scenes
  const jobs = await db.query<{ kind: string; status: JobStatus }>('select kind, status from job where turn_id = $1', [
    turnId,
  ])
  const last = jobs.find((job) => job.kind === 'direct') ?? jobs.find((job) => job.kind === 'transcribe')
  return last && last.status !== 'failed' ? null : []
}

function overall(statuses: ReadonlySet<JobStatus>): Understanding['status'] {
  if (statuses.has('failed')) return 'failed'
  if (statuses.has('daily_limit')) return 'daily_limit'
  return statuses.has('waiting') || statuses.has('running') ? 'waiting' : 'ready'
}
