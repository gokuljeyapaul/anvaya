import type { PersonId, Scene, Transcript, TurnId, Understanding } from '@anvaya/shared'
import type { Trash } from '../core/trash'
import type { DatabasePort, Judgement } from '../integrations/ports'
import { WITHOUT_AI } from './length'
import { textOf } from './lines'
import type { JobStatus } from './queue'
import { canBeAShow } from './scenes'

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

/**
 * False when the turn was deleted while AI was working on it, or its author said no to that. Until this is saved, they
 * can't change their mind. Also when a sound was there already: the first one stays, so nobody loses a file.
 */
export async function saveResult<K extends keyof Results>(
  db: DatabasePort,
  turnId: TurnId,
  kind: K,
  content: Results[K],
): Promise<boolean> {
  const ifThere = kind === 'read_aloud' ? 'nothing' : 'update set content = excluded.content, created_at = now()'
  const saved = await db.query(
    `insert into derived (turn_id, kind, content)
     select turn.id, $2, $3::jsonb from turn
       join consent on consent.person_id = turn.author_id and consent.kind = 'ai_processing' and consent.granted
      where turn.id = $1 for key share of turn for share of consent
     on conflict (turn_id, kind) do ${ifThere}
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

/** For someone who no longer allows AI. Their recordings stay. */
export async function forgetMadeOf(tx: DatabasePort, trash: Pick<Trash, 'add'>, author: PersonId): Promise<void> {
  const theirs = 'turn_id in (select id from turn where author_id = $1)'
  const made = await tx.query<{ path: string | null }>(
    `delete from derived where ${theirs} returning case when kind = 'read_aloud' then content->>'path' end as path`,
    [author],
  )
  await trash.add(
    tx,
    made.flatMap(({ path }) => path ?? []),
  )
  await tx.query(`delete from job where ${theirs}`, [author])
}

export async function soundsOf(db: DatabasePort, turnIds: TurnId[]): Promise<string[]> {
  const rows = await db.query<{ path: string }>(
    `select content->>'path' as path from derived where kind = 'read_aloud' and turn_id = any($1::uuid[])`,
    [turnIds],
  )
  return rows.map(({ path }) => path)
}

/**
 * Null when nothing was asked of AI, which is what happens without permission. `withReadAloud` is false for somebody who
 * may not know that there is such a thing, or how it is going.
 */
export async function understandingOf(
  db: DatabasePort,
  turnId: TurnId,
  withReadAloud = true,
): Promise<Understanding | null> {
  // The theatre is an extra: if it fails, the story is still understood.
  const jobs = await db.query<{ status: JobStatus }>(
    `select status from job where turn_id = $1 and kind <> 'direct' and ($2 or kind <> 'read_aloud')`,
    [turnId, withReadAloud],
  )
  const made = await readResults(db, turnId)
  const results = withReadAloud ? made : withoutReadAloud(made)
  if (jobs.length === 0 && Object.keys(results).length === 0) return null

  const { transcript, translation, suggestions } = results
  return {
    status: overall(new Set(jobs.map((job) => job.status)), withReadAloud ? isComplete(results) : Boolean(transcript)),
    transcript: transcript ?? null,
    translation: translation ?? [],
    wordsWorthKeeping: spelled(results),
    nextQuestion: suggestions?.nextQuestion ?? null,
  }
}

/**
 * Null when nobody writes it down, or when that waits for money or didn't work at once, because a story shouldn't be
 * closed for so long. `text` is null while it is coming.
 */
export async function writtenDown(db: DatabasePort, turnId: TurnId): Promise<{ text: string | null } | null> {
  const { transcript } = await readResults(db, turnId)
  if (transcript) return { text: textOf(transcript.words) }
  const coming = await db.query(
    `select 1 from job where turn_id = $1 and kind = 'transcribe'
        and (status = 'waiting' and attempts = 0 or status = 'running' and attempts <= 1
             or status in ('waiting', 'running') and external_id is not null)`,
    [turnId],
  )
  return coming.length > 0 ? { text: null } : null
}

/** When each word is said in the recording. Empty when nothing was written down. */
export async function wordStartsOf(db: DatabasePort, turnId: TurnId): Promise<number[]> {
  const { transcript } = await readResults(db, turnId)
  return transcript?.words.map(({ startMs }) => startMs) ?? []
}

const withoutReadAloud = ({ read_aloud: _hidden, ...others }: Partial<Results>): Partial<Results> => others

/** Until a word is spelled, it is shown in its own letters. */
const spelled = ({ transcript, suggestions }: Partial<Results>): Understanding['wordsWorthKeeping'] =>
  (suggestions?.wordsWorthKeeping ?? []).map(({ word, meaning, spelling }) => ({
    word,
    meaning,
    spelling: spelling ?? transcript?.words[word]?.text ?? '',
  }))

/** Null unless it was judged fit for a show, which is also what a child may hear. */
export async function gentleJudgementOf(db: DatabasePort, turnId: TurnId): Promise<Judgement | null> {
  const { judgement } = await readResults(db, turnId)
  return judgement && canBeAShow(judgement) ? judgement : null
}

/** Null while the theatre is still to come. Empty when there is no show to offer. */
export async function scenesFor(db: DatabasePort, turnId: TurnId): Promise<Scene[] | null> {
  const { scenes } = await readResults(db, turnId)
  if (scenes) return scenes
  const jobs = await db.query<{ kind: string; status: JobStatus }>('select kind, status from job where turn_id = $1', [
    turnId,
  ])
  const last = jobs.find((job) => job.kind === 'direct') ?? jobs.find((job) => job.kind === 'transcribe')
  // The transcript asks for the scenes, so once it is done without them, they failed and have been cleared.
  return last && STILL_COMING.has(last.status) ? null : []
}
const STILL_COMING = new Set<JobStatus>(['waiting', 'running', 'daily_limit'])

function overall(statuses: ReadonlySet<JobStatus>, isDone: boolean): Understanding['status'] {
  const whyNoAi = WITHOUT_AI.find((why) => statuses.has(why))
  if (whyNoAi) return whyNoAi
  if (statuses.has('failed')) return 'failed'
  if (statuses.has('daily_limit')) return 'daily_limit'
  if (statuses.has('waiting') || statuses.has('running')) return 'waiting'
  return isDone ? 'ready' : 'failed'
}

/** Finished jobs are cleared after a while, so what they made has to say it. A question is only read aloud. */
const isComplete = ({ read_aloud, translation, suggestions }: Partial<Results>) =>
  Boolean(read_aloud ?? (translation && suggestions))
