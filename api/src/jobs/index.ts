import type { Scene, TurnId, Understanding } from '@anvaya/shared'
import type { Trash } from '../core/trash'
import type { AiPorts, DatabasePort, FilesPort } from '../integrations/ports'
import { createPaidAi } from './paid-ai'
import {
  addJob,
  dropJobs,
  finishJob,
  jobAwaiting,
  retryJob,
  startRound,
  takeJob,
  waitForCallback,
  waitForTomorrow,
} from './queue'
import type { Job } from './queue'
import { readResults, saveResult, scenesFor, understandingOf } from './results'
import type { ReadAloud } from './results'
import { createSpending, DailyLimitReached } from './spending'
import { STEPS, stepsAfterTranscript, turnForAi } from './steps'

export interface JobsNeeds {
  db: DatabasePort
  files: FilesPort
  ai: AiPorts
  trash: Pick<Trash, 'add'>
  dailyLimitPaise: number
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
}

export interface Jobs {
  /** Queues the AI steps for a new turn, if its author allows AI. Part of the caller's transaction. */
  begin: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  /** Starts work without making anyone wait for it. */
  wake: () => void
  /** Works through everything that is ready. Never throws. */
  tick: () => Promise<void>
  /** The speech service says a transcript is ready. Unknown and repeated messages do nothing. */
  transcriptReady: (externalId: string) => void
  understandingOf: (db: DatabasePort, turnId: TurnId) => Promise<Understanding | null>
  /** Null while the theatre is still to come. Empty when there is no show to offer. */
  scenesFor: (db: DatabasePort, turnId: TurnId) => Promise<Scene[] | null>
  readAloudOf: (db: DatabasePort, turnId: TurnId) => Promise<ReadAloud | null>
}

/** Runs the AI steps, retries them and respects the daily limit. Owns: job, spending, derived. */
export function createJobs({ db, files, ai, trash, dailyLimitPaise, report, background }: JobsNeeds): Jobs {
  const needs = { db, files, trash, ai: createPaidAi(ai, createSpending(db, dailyLimitPaise)) }

  async function run(job: Job): Promise<void> {
    const turn = await turnForAi(db, job.turnId)
    if (!turn) {
      await dropJobs(db, job.turnId)
      return
    }
    const outcome = await STEPS[job.kind](needs, turn)
    if (outcome === 'done') await finishJob(db, job)
    else await waitForCallback(db, job, outcome.waitingFor)
  }

  async function storeTranscript(job: Job, externalId: string): Promise<void> {
    const transcript = await needs.ai.fetchTranscript(externalId)
    await db.transaction(async (tx) => {
      if (!(await finishJob(tx, job))) return
      await saveResult(tx, job.turnId, 'transcript', transcript)
      const [turn] = await tx.query<{ kind: 'question' | 'story' | 'reply' }>('select kind from turn where id = $1', [
        job.turnId,
      ])
      for (const kind of turn ? stepsAfterTranscript(turn.kind) : []) await addJob(tx, job.turnId, kind)
    })
  }

  async function attempt(job: Job, work: () => Promise<void>): Promise<void> {
    try {
      await work()
    } catch (error) {
      if (error instanceof DailyLimitReached) {
        await waitForTomorrow(db, job)
        return
      }
      // The original error may quote the story, so only its kind is reported.
      report(new Error(`AI step ${job.kind} failed: ${error instanceof Error ? error.name : 'unknown'}`))
      await retryJob(db, job)
    }
  }

  const tick = async (): Promise<void> => {
    try {
      const round = await startRound(db)
      for (let job = await takeJob(db, round); job; job = await takeJob(db, round)) {
        const current = job
        await attempt(current, () => run(current))
      }
    } catch (error) {
      report(error)
    }
  }

  const receive = async (externalId: string): Promise<void> => {
    try {
      const job = await jobAwaiting(db, externalId)
      if (!job) return
      await attempt(job, () => storeTranscript(job, externalId))
    } catch (error) {
      report(error)
    }
    await tick()
  }

  return {
    async begin(tx, turnId) {
      const turn = await turnForAi(tx, turnId)
      if (turn) await addJob(tx, turnId, turn.audioPath === null ? 'read_aloud' : 'transcribe')
    },
    wake: () => {
      background(tick())
    },
    tick,
    transcriptReady: (externalId) => {
      background(receive(externalId))
    },
    understandingOf,
    scenesFor,
    readAloudOf: async (from, turnId) => (await readResults(from, turnId)).read_aloud ?? null,
  }
}
