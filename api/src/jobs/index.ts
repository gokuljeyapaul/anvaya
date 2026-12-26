import type { PersonId, Scene, TurnId, Understanding } from '@anvaya/shared'
import { isFine } from '../access/safe'
import { holdAiConsent } from '../core/consent'
import type { Trash } from '../core/trash'
import { AiFailed } from '../integrations/ports'
import type { AiPorts, Beside, DatabasePort, FilesPort, Judgement } from '../integrations/ports'
import { createLetterWork } from './letters'
import { whyNoAi } from './length'
import { createPaidAi, NoLongerAllowed } from './paid-ai'
import type { PaidAi, Payer } from './paid-ai'
import { createReadingWork } from './readings'
import type { Tales } from './readings'
import {
  addJob,
  dropJobs,
  finishJob,
  giveUpJob,
  leaveWithoutAi,
  noteOutsideJob,
  retryJob,
  startRound,
  takeAwaited,
  takeJob,
  waitForCallback,
  waitForMoney,
} from './queue'
import type { Job } from './queue'
import {
  gentleJudgementOf,
  wordStartsOf,
  readResults,
  saveResult,
  scenesFor,
  soundsOf,
  understandingOf,
  writtenDown,
} from './results'
import type { ReadAloud } from './results'
import { DailyLimitReached } from './spending'
import type { DailyLimits } from './spending'
import { firstStepOf, STEPS, stepsAfterTranscript, turnForAi } from './steps'
import type { TurnForAi, TurnKind } from './steps'

export { forgetMadeOf } from './results'
export { NoLongerAllowed } from './paid-ai'
export { DAILY_SHARE_PAISE, DailyLimitReached, forgetSpendingOf } from './spending'
export { askForTranslation, beginDraft, forgetTranslationsOf, madeForDraft, stopDrafts, translationOf } from './letters'
export type { LetterSource } from './letters'
export { beginReading, filesOfReadings, IS_A_PIECE, READING_PLACE, READING_STATUS, wordsOfStory } from './readings'
export { IS_A_NEW_SOUND } from './steps'

export interface JobsNeeds extends DailyLimits {
  db: DatabasePort
  files: FilesPort
  ai: AiPorts
  trash: Pick<Trash, 'add' | 'empty'>
  tales: Tales
  report: (error: unknown) => void
  background: (work: Promise<void>) => void
  /** It was written down, or that didn't work, and the look at it waited for that. */
  noteTried: (turnId: TurnId) => void
}

export type HelperAi = NonNullable<PaidAi['helper']> & Pick<PaidAi, 'readAloud'>

export interface Jobs {
  /** Has a new turn written down, if its author allows AI. The look at it reads that too, so nothing else is made yet. */
  writeDown: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  /** What was written down of it. Null when nobody does that now, and `text` is null while it is still coming. */
  writtenDown: (turnId: TurnId) => Promise<{ text: string | null } | null>
  /** Nobody may see it, so nothing is kept of it. */
  forgetWritten: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  /** Queues the other AI steps once others may see a turn. The turn must be held. */
  begin: (tx: DatabasePort, turnId: TurnId) => Promise<void>
  /** What AI made of their stories went with their no. This asks for it again, but only of what they told with a yes. */
  beginAgain: (tx: DatabasePort, author: PersonId) => Promise<void>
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
  /** When each word is said in the recording. Empty when nothing was written down. */
  wordStartsOf: (db: DatabasePort, turnId: TurnId) => Promise<number[]>
  readAloudOf: (db: DatabasePort, turnId: TurnId) => Promise<ReadAloud | null>
  /** Where the sounds made from these turns are kept. */
  soundsOf: (db: DatabasePort, turnIds: TurnId[]) => Promise<string[]>
  /** Asked for at once, and paid for by the writer. No when they said no to AI, when there is no money or it fails. */
  soundsLikeItsOwn: (writer: PersonId, input: Beside) => Promise<boolean>
  /** For somebody talking to the voice helper, who can't wait for a job. Every call pays first. Null when there is none. */
  helperFor: ((person: PersonId) => HelperAi) | null
}

async function addNext(tx: DatabasePort, turnId: TurnId, kind: TurnKind): Promise<void> {
  for (const next of stepsAfterTranscript(kind)) await addJob(tx, turnId, next)
}

/** Words that somebody added to what they asked themselves are for no single other person, so nobody has them read aloud. */
const HAS_LISTENER = `(audio_path is not null or not exists (
  select 1 from thread where thread.id = turn.thread_id and thread.asked_by = thread.teller_id))`

const isOpen = async (tx: DatabasePort, turnId: TurnId) =>
  (await tx.query(`select 1 where ${isFine({ kind: 'turn', id: '$1' })}`, [turnId])).length > 0

const payerOf = ({ authorId, linkMaker }: TurnForAi): Payer => ({
  pays: linkMaker ?? authorId,
  byLinks: linkMaker !== null,
  allows: authorId,
})

const AFTER_FAILURE = { retry: retryJob, give_up: giveUpJob, wait_for_credits: waitForMoney }

/** Runs the AI steps, retries them and respects the daily limit. Owns: job, spending, spending_share, served, derived, letter_job, letter_made, reading_job. */
export function createJobs(given: JobsNeeds): Jobs {
  const { db, files, ai, trash, tales, report, background } = given
  const aiFor = createPaidAi(db, ai, given)
  const needs = { db, files, trash, aiFor }
  const workOnLetters = createLetterWork({ ...needs, report })
  const workOnReadings = createReadingWork({ ...needs, tales, report })

  async function run(job: Job): Promise<void> {
    const turn = await turnForAi(db, job.turnId)
    if (!turn) {
      await dropJobs(db, job.turnId)
      return
    }
    if (job.externalId !== null) {
      await storeTranscript(job, turn, job.externalId)
      return
    }
    const whyNot = job.kind === 'transcribe' ? whyNoAi(turn.seconds) : null
    if (whyNot) {
      await leaveWithoutAi(db, job, whyNot)
      return
    }
    const itsAi = aiFor(payerOf(turn))
    const outcome = await STEPS[job.kind]({ ...needs, ai: itsAi }, turn, (externalId) =>
      noteOutsideJob(db, job, externalId),
    )
    if (outcome === 'done') await finishJob(db, job)
    else await waitForCallback(db, job, outcome.waitingFor)
  }

  async function storeTranscript(job: Job, turn: TurnForAi, externalId: string): Promise<void> {
    const itsAi = aiFor(payerOf(turn))
    const transcript = await itsAi.fetchTranscript(externalId)
    await db.transaction(async (tx) => {
      // First of all, as when they say no, so the two can't wait for each other.
      const isAllowed = await holdAiConsent(tx, turn.authorId)
      // The turn before the job, as when a turn is deleted, so the two can't wait for each other. Nobody can let others
      // see it meanwhile, so either they begin the next steps or we do.
      const [told] = await tx.query<{ kind: TurnKind }>('select kind from turn where id = $1 for no key update', [
        job.turnId,
      ])
      if (!(await finishJob(tx, job))) return
      await itsAi.countWords(tx, transcript, turn.seconds)
      if (!isAllowed) return
      await saveResult(tx, job.turnId, 'transcript', transcript)
      if (told && (await isOpen(tx, job.turnId))) await addNext(tx, job.turnId, told.kind)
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
      if (error instanceof NoLongerAllowed) {
        await dropJobs(db, job.turnId)
        return
      }
      // The original error may quote the story, so only its kind is reported.
      report(new Error(`AI step ${job.kind} failed: ${error instanceof Error ? error.name : 'unknown'}`))
      await AFTER_FAILURE[error instanceof AiFailed ? error.failure.next : 'retry'](db, job)
    } finally {
      if (job.kind === 'transcribe') given.noteTried(job.turnId)
    }
  }

  async function workThrough(round: string): Promise<void> {
    for (let job = await takeJob(db, round); job; job = await takeJob(db, round)) await attempt(job)
  }

  function helperFor(person: PersonId): HelperAi {
    const { helper, readAloud } = aiFor({ pays: person, allows: person })
    if (!helper) throw new Error('There is no voice helper')
    return { ...helper, readAloud }
  }

  const soundsLikeItsOwn = (writer: PersonId, input: Beside) =>
    aiFor({ pays: writer, allows: writer })
      .judgeSide(input)
      .catch((error: unknown) => {
        const isUsual = error instanceof DailyLimitReached || error instanceof NoLongerAllowed
        // Only its kind, because it may quote what somebody hasn't even sent.
        if (!isUsual) report(new Error(`A hint failed: ${error instanceof Error ? error.name : 'unknown'}`))
        return false
      })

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
    async writeDown(tx, turnId) {
      const turn = await turnForAi(tx, turnId)
      if (!turn) return
      // A yes that comes later doesn't count for this.
      await tx.query('update turn set with_ai = true where id = $1', [turnId])
      if (turn.audioPath !== null) await addJob(tx, turnId, 'transcribe')
    },
    writtenDown: (turnId) => writtenDown(db, turnId),
    async forgetWritten(tx, turnId) {
      await dropJobs(tx, turnId)
      await tx.query('delete from derived where turn_id = $1', [turnId])
    },
    async begin(tx, turnId) {
      const [turn] = await tx.query<{ kind: TurnKind; audioPath: string | null }>(
        `select kind, audio_path as "audioPath" from turn where id = $1 and with_ai and ${HAS_LISTENER}`,
        [turnId],
      )
      if (!turn || !(await turnForAi(tx, turnId))) return
      const { transcript } = await readResults(tx, turnId)
      if (transcript) await addNext(tx, turnId, turn.kind)
      else await addJob(tx, turnId, firstStepOf(turn.audioPath))
    },
    async beginAgain(tx, author) {
      const told = await tx.query<{ id: TurnId; audioPath: string | null }>(
        `select id, audio_path as "audioPath" from turn
          where author_id = $1 and with_ai and ${HAS_LISTENER} and ${isFine({ kind: 'turn', id: 'turn.id' })} order by created_at, id`,
        [author],
      )
      for (const { id, audioPath } of told) await addJob(tx, id, firstStepOf(audioPath))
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
    wordStartsOf,
    readAloudOf: async (from, turnId) => (await readResults(from, turnId)).read_aloud ?? null,
    soundsOf,
    soundsLikeItsOwn,
    helperFor: ai.helper && helperFor,
  }
}
