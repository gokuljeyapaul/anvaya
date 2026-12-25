import type { Scene, TurnId, Understanding } from '@anvaya/shared'
import type { Trash } from '../core/trash'
import { AiFailed } from '../integrations/ports'
import type { AiPorts, DatabasePort, FilesPort, Judgement } from '../integrations/ports'
import { createLetterWork } from './letters'
import { createPaidAi } from './paid-ai'
import type { PaidAi } from './paid-ai'
import { createReadingWork } from './readings'
import type { Tales } from './readings'
import {
  addJob,
  dropJobs,
  finishJob,
  giveUpJob,
  noteOutsideJob,
  retryJob,
  startRound,
  takeAwaited,
  takeJob,
  waitForCallback,
  waitForMoney,
} from './queue'
import type { Job } from './queue'
import { gentleJudgementOf, readResults, saveResult, scenesFor, soundsOf, understandingOf } from './results'
import type { ReadAloud } from './results'
import { createSpending, DailyLimitReached } from './spending'
import { STEPS, stepsAfterTranscript, turnForAi } from './steps'

export { DailyLimitReached } from './spending'
export { askForTranslation, beginDraft, forgetTranslationsOf, madeForDraft, stopDrafts, translationOf } from './letters'
export type { LetterSource } from './letters'
export { beginReading, filesOfReadings, IS_A_PIECE, READING_PLACE, READING_STATUS, wordsOfStory } from './readings'
export { SOUND_PLACE } from './steps'

export interface JobsNeeds {
  db: DatabasePort
  files: FilesPort
  ai: AiPorts
  trash: Pick<Trash, 'add' | 'empty'>
  tales: Tales
  dailyLimitPaise: number
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
}

export type HelperAi = NonNullable<PaidAi['helper']> & Pick<PaidAi, 'readAloud'>

export interface Jobs {
  /** Queues the AI steps for a new turn, if its author allows AI. Part of the caller's transaction. */
  begin: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  /** Starts work without making anyone wait for it. */
  wake: () => void
  /** Works through everything that is ready. Never throws. */
  tick: () => Promise<void>
  /** The speech service says a transcript is ready. Unknown and repeated messages do nothing. */
  transcriptReady: (externalId: string) => void
  understandingOf: (db: DatabasePort, turnId: TurnId, withReadAloud?: boolean) => Promise<Understanding | null>
  /** Null while the theatre is still to come. Empty when there is no show to offer. */
  scenesFor: (db: DatabasePort, turnId: TurnId) => Promise<Scene[] | null>
  /** Null unless it was judged fit for a show, which is also what a child may hear. */
  gentleJudgementOf: (db: DatabasePort, turnId: TurnId) => Promise<Judgement | null>
  readAloudOf: (db: DatabasePort, turnId: TurnId) => Promise<ReadAloud | null>
  /** Where the sounds made from these turns are kept. */
  soundsOf: (db: DatabasePort, turnIds: TurnId[]) => Promise<string[]>
  /** For the voice helper, which can't wait for a job. Every call pays first, like a job. Null when there is none. */
  helper: HelperAi | null
}

const AFTER_FAILURE = { retry: retryJob, give_up: giveUpJob, wait_for_credits: waitForMoney }

/** Runs the AI steps, retries them and respects the daily limit. Owns: job, spending, derived, letter_job, letter_made, reading_job. */
export function createJobs(given: JobsNeeds): Jobs {
  const { db, files, ai, trash, tales, dailyLimitPaise, report, background } = given
  const needs = { db, files, trash, ai: createPaidAi(ai, createSpending(db, dailyLimitPaise)) }
  const workOnLetters = createLetterWork({ ...needs, report })
  const workOnReadings = createReadingWork({ ...needs, tales, report })

  async function run(job: Job): Promise<void> {
    const turn = await turnForAi(db, job.turnId)
    if (!turn) {
      await dropJobs(db, job.turnId)
      return
    }
    if (job.externalId !== null) {
      await storeTranscript(job, job.externalId)
      return
    }
    const outcome = await STEPS[job.kind](needs, turn, (externalId) => noteOutsideJob(db, job, externalId))
    if (outcome === 'done') await finishJob(db, job)
    else await waitForCallback(db, job, outcome.waitingFor)
  }

  async function storeTranscript(job: Job, externalId: string): Promise<void> {
    const transcript = await needs.ai.fetchTranscript(externalId)
    await db.transaction(async (tx) => {
      // The turn before the job, as when a turn is deleted, so the two can't wait for each other.
      const [turn] = await tx.query<{ kind: 'question' | 'story' | 'reply' }>(
        'select kind from turn where id = $1 for key share',
        [job.turnId],
      )
      if (!(await finishJob(tx, job))) return
      await needs.ai.countMinutes(tx, transcript)
      await saveResult(tx, job.turnId, 'transcript', transcript)
      for (const kind of turn ? stepsAfterTranscript(turn.kind) : []) await addJob(tx, job.turnId, kind)
    })
  }

  async function attempt(job: Job): Promise<void> {
    try {
      await run(job)
    } catch (error) {
      if (error instanceof DailyLimitReached) {
        await waitForMoney(db, job)
        return
      }
      // The original error may quote the story, so only its kind is reported.
      report(new Error(`AI step ${job.kind} failed: ${error instanceof Error ? error.name : 'unknown'}`))
      await AFTER_FAILURE[error instanceof AiFailed ? error.failure.next : 'retry'](db, job)
    }
  }

  async function workThrough(round: string): Promise<void> {
    for (let job = await takeJob(db, round); job; job = await takeJob(db, round)) await attempt(job)
  }

  const tick = async (): Promise<void> => {
    try {
      const round = await startRound(db)
      await workThrough(round)
      // A long tale takes minutes, and no letter should wait for it.
      const both = await Promise.allSettled([workOnLetters(round), workOnReadings(round)])
      for (const one of both) if (one.status === 'rejected') report(one.reason)
    } catch (error) {
      report(error)
    }
  }

  const receive = async (externalId: string): Promise<void> => {
    try {
      // The round starts first, so a transcript that can't be fetched now waits for a later one.
      const round = await startRound(db)
      const job = await takeAwaited(db, externalId)
      if (!job) return
      await attempt(job)
      await workThrough(round)
    } catch (error) {
      report(error)
    }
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
    gentleJudgementOf,
    readAloudOf: async (from, turnId) => (await readResults(from, turnId)).read_aloud ?? null,
    soundsOf,
    helper: needs.ai.helper && { ...needs.ai.helper, readAloud: needs.ai.readAloud },
  }
}
