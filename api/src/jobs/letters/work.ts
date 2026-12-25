import type { Language, LetterDraftId, LetterId } from '@anvaya/shared'
import { holdAiConsent } from '../../core/consent'
import { AiFailed } from '../../integrations/ports'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { whyNoAi } from '../length'
import { NoLongerAllowed } from '../paid-ai'
import type { AiFor } from '../paid-ai'
import { DailyLimitReached } from '../spending'
import { countedFor, draftForAi, letterForAi } from './asked'
import type { Counted, DraftForAi } from './asked'
import {
  addForgetting,
  finishLetterJob,
  leaveWithoutAi,
  letGo,
  lookLater,
  MOST_STARTS,
  noteBeginning,
  noteStarted,
  SOON,
  takeLetterJob,
  tryAgain,
  waitForMoney,
} from './queue'
import type { LetterJob } from './queue'

export interface LetterWorkNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'read'>
  aiFor: AiFor
  report: (error: unknown) => void
}

interface Reading {
  text: string
  doubtful?: string[]
  /** Only for a recording. */
  seconds?: number
}

const A_MINUTE = 60

/** Any other mistake is ours or the network's. */
const UNKNOWN = { charged: true, next: 'retry' } as const

/** It may have been paid for, and nobody can ask for it. Starting it again could pay twice, so that is the end. */
const lost = (name: string) => new AiFailed(name, { charged: true, next: 'give_up' })

/** Works through everything AI does for letters, one at a time, until nothing is due. */
export function createLetterWork({ db, files, aiFor, report }: LetterWorkNeeds) {
  const free = aiFor({ pays: null, allows: null })
  const bytesAt = async (path: string) => new Response(await files.read(path)).arrayBuffer()

  async function start(job: LetterJob, draft: DraftForAi): Promise<void> {
    if (job.hasBegun) throw lost('Interrupted')
    const { language, paths, bytes, seconds, writer } = draft
    const ai = aiFor({ pays: writer, allows: writer })
    if (job.kind === 'read_pages') {
      // The same pages find the same job, so this can be tried again without paying twice.
      const { jobId } = await ai.startReading({ pages: paths.map((path) => () => bytesAt(path)), language })
      await noteStarted(db, job, jobId)
      return
    }
    const [path] = paths
    if (path === undefined) throw lost('NoRecording')
    const whyNot = whyNoAi(seconds)
    if (whyNot) {
      await leaveWithoutAi(db, job, whyNot)
      return
    }
    if (!(await noteBeginning(db, job))) return
    const { jobId } = await ai
      .startTidying({ open: () => files.read(path), bytes, seconds, language })
      .catch((error: unknown) => {
        throw wasNeverStarted(error) ? error : lost(error instanceof Error ? error.name : 'unknown')
      })
    await keepOrForget(job, jobId)
  }

  async function keepOrForget(job: LetterJob, externalId: string): Promise<void> {
    const note = () => noteStarted(db, job, externalId)
    try {
      // It may have been sent or deleted while this started.
      if (!(await note().catch(note))) await addForgetting(db, { ...job, externalId })
    } catch {
      await free.forgetLetter(externalId).catch(() => undefined)
      throw lost('IdNotKept')
    }
  }

  async function look(job: LetterJob, jobId: string, draft: DraftForAi): Promise<void> {
    const found = job.kind === 'dictate' ? await free.fetchLetter(jobId) : await free.fetchReading(jobId)
    if (found.status === 'working') await lookLater(db, job, SOON)
    else await saveReading(job, draft, found)
  }

  const count = async (tx: DatabasePort, { writer, seconds }: Counted, used: number | undefined) => {
    if (used !== undefined) await aiFor({ pays: writer, allows: null }).countSeconds(tx, used, seconds)
  }

  /** Saved first, and only then forgotten at Sarvam. */
  function saveReading(job: LetterJob, draft: DraftForAi, reading: Reading): Promise<void> {
    return db.transaction(async (tx) => {
      const isAllowed = await holdAiConsent(tx, draft.writer)
      await tx.query('select 1 from letter_draft where id = $1 for key share', [job.draftId])
      if (!isAllowed) {
        const wasMine = await letGo(tx, job)
        if (wasMine) await count(tx, draft, reading.seconds)
        return
      }
      if (!(await finishLetterJob(tx, job))) return
      await tx.query(
        `insert into letter_made (draft_id, language, text, doubtful)
         select id, language, $2, coalesce($3::text[], '{}') from letter_draft where id = $1`,
        [job.draftId, reading.text, reading.doubtful ?? null],
      )
      await addForgetting(tx, job)
      await count(tx, draft, reading.seconds)
    })
  }

  async function workOnDraft(job: LetterJob, draftId: LetterDraftId): Promise<void> {
    const draft = await draftForAi(db, draftId)
    if (!draft) await db.transaction((tx) => letGo(tx, job))
    else if (job.externalId === null) await start(job, draft)
    else await look(job, job.externalId, draft)
  }

  async function translate(job: LetterJob, letterId: LetterId, to: Language): Promise<void> {
    const letter = await letterForAi(db, letterId)
    if (!letter) {
      await finishLetterJob(db, job)
      return
    }
    const text = await aiFor({ pays: job.askedBy, allows: letter.writer }).translateLetter({
      text: letter.text,
      from: letter.from,
      to,
    })
    await db.transaction(async (tx) => {
      const isAllowed = await holdAiConsent(tx, letter.writer)
      await tx.query('select 1 from letter where id = $1 for share', [letterId])
      if (!(await finishLetterJob(tx, job)) || !isAllowed) return
      await tx.query('insert into letter_made (letter_id, language, text) values ($1, $2, $3)', [letterId, to, text])
    })
  }

  async function forget(job: LetterJob, jobId: string): Promise<void> {
    const { status } = await free.forgetLetter(jobId)
    if (status === 'working') await lookLater(db, job, A_MINUTE)
    else await finishLetterJob(db, job)
  }

  async function run(job: LetterJob): Promise<void> {
    // Whoever took it before never came back, each time.
    if (job.starts > MOST_STARTS) throw lost('Interrupted')
    if (job.kind === 'forget' && job.externalId !== null) await forget(job, job.externalId)
    else if (job.draftId !== null) await workOnDraft(job, job.draftId)
    else if (job.letterId !== null && job.language !== null) await translate(job, job.letterId, job.language)
  }

  async function afterFailure(job: LetterJob, error: unknown): Promise<void> {
    const failure = error instanceof AiFailed ? error.failure : UNKNOWN
    if (failure.next === 'wait_for_credits') {
      if (job.externalId === null) await waitForMoney(db, job)
      else await lookLater(db, job, A_MINUTE)
      return
    }
    const wasStarted = job.kind !== 'forget' && job.externalId !== null
    if (wasStarted && !failure.charged) await endForFree(job, failure.next === 'retry')
    else if (failure.next === 'give_up' || !(await tryAgain(db, job))) await db.transaction((tx) => letGo(tx, job))
  }

  /** What was started came to nothing, and the money set aside for it goes back, once. */
  function endForFree(job: LetterJob, mayStartOver: boolean): Promise<void> {
    return db.transaction(async (tx) => {
      const counted = job.draftId === null ? null : await countedFor(tx, job.draftId)
      const wasMine = await letGo(tx, job, mayStartOver)
      if (wasMine && counted && job.kind === 'dictate') await count(tx, counted, 0)
    })
  }

  async function attempt(job: LetterJob): Promise<void> {
    try {
      await run(job)
    } catch (error) {
      if (error instanceof DailyLimitReached) {
        await waitForMoney(db, job)
        return
      }
      if (error instanceof NoLongerAllowed) {
        await (job.draftId === null ? finishLetterJob(db, job) : db.transaction((tx) => letGo(tx, job)))
        return
      }
      // The original error may quote the letter, so only its kind is reported.
      report(new Error(`AI step ${job.kind} failed: ${error instanceof Error ? error.name : 'unknown'}`))
      await afterFailure(job, error)
    }
  }

  return async (round: string): Promise<void> => {
    for (let job = await takeLetterJob(db, round); job; job = await takeLetterJob(db, round)) await attempt(job)
  }
}

const wasNeverStarted = (error: unknown) =>
  error instanceof DailyLimitReached ||
  error instanceof NoLongerAllowed ||
  (error instanceof AiFailed && !error.failure.charged)
