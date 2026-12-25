import type { Trash } from '../../core/trash'
import { AiFailed } from '../../integrations/ports'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { NoLongerAllowed } from '../paid-ai'
import type { AiFor } from '../paid-ai'
import { DailyLimitReached } from '../spending'
import { whatToSay } from './asked'
import type { Tales, ToSay } from './asked'
import { piecesOf } from './pieces'
import {
  finishReading,
  giveUp,
  isGone,
  notePiece,
  pieceOf,
  placeOf,
  takeReadingJob,
  tryAgain,
  waitForMoney,
} from './queue'
import type { ReadingJob } from './queue'

export interface ReadingWorkNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'read' | 'write'>
  trash: Pick<Trash, 'add' | 'empty'>
  aiFor: AiFor
  tales: Tales
  report: (error: unknown) => void
}

/** Reads tales and stories aloud, a piece at a time. Each piece is kept once it is paid for. */
export function createReadingWork({ db, files, trash, aiFor, tales, report }: ReadingWorkNeeds) {
  const bytesAt = async (path: string) => new Response(await files.read(path)).arrayBuffer()

  async function say(piece: string, { language, copied, payer }: ToSay) {
    const ai = aiFor(payer)
    if (!copied) return ai.readAloud({ text: piece, language })
    const { samplePath, consent } = copied
    return ai.readAloudAs({ sample: await bytesAt(samplePath), text: piece, language, consent })
  }

  /** `written` gets the place of every file just before it is made. */
  async function run(job: ReadingJob, written: string[]): Promise<void> {
    for (let next = job.pieces; ; next += 1) {
      const wanted = await whatToSay(db, tales, job)
      if (!wanted) {
        await giveUp(db, job)
        return
      }
      const pieces = piecesOf(wanted.text)
      const piece = pieces[next]
      if (piece === undefined) {
        await join(job, pieces.length, wanted.contentType, written)
        return
      }
      const { audio, contentType } = await say(piece, wanted)
      const path = pieceOf(job.readingId, next)
      written.push(path)
      await files.write({ path, content: audio, contentType })
      if (!(await notePiece(db, job, contentType))) return
    }
  }

  /** One sound after the other, as an MP3 may be. The pieces are no longer needed then. */
  async function join(job: ReadingJob, count: number, contentType: string | null, written: string[]): Promise<void> {
    if (count === 0 || contentType === null) throw new AiFailed('NothingToRead', { charged: false, next: 'give_up' })
    const places = Array.from({ length: count }, (_, piece) => pieceOf(job.readingId, piece))
    const sounds: ArrayBuffer[] = []
    for (const place of places) sounds.push(await bytesAt(place))
    const path = placeOf(job.readingId)
    written.push(path)
    await files.write({ path, content: await new Blob(sounds).arrayBuffer(), contentType })
    await db.transaction(async (tx) => {
      if ((await finishReading(tx, job)) !== null) await trash.add(tx, places)
    })
    await trash.empty()
  }

  async function afterFailure(job: ReadingJob, error: unknown): Promise<void> {
    const next = error instanceof AiFailed ? error.failure.next : 'retry'
    if (error instanceof DailyLimitReached || next === 'wait_for_credits') await waitForMoney(db, job)
    else if (next === 'give_up' || error instanceof NoLongerAllowed) await giveUp(db, job)
    else await tryAgain(db, job)
  }

  async function attempt(job: ReadingJob): Promise<void> {
    const written: string[] = []
    let failed: { error: unknown } | null = null
    try {
      await run(job, written)
    } catch (error) {
      failed = { error }
    }
    // Deleted while we were at it. What failed then doesn't matter, but nothing we just wrote may stay.
    if (await isGone(db, job)) {
      await trash.add(db, written)
      if (written.length > 0) await trash.empty()
      return
    }
    if (!failed) return
    const { error } = failed
    // The original error may quote the story or name somebody, so only its kind is reported.
    if (!(error instanceof DailyLimitReached || error instanceof NoLongerAllowed)) {
      report(new Error(`AI step read_tale failed: ${error instanceof Error ? error.name : 'unknown'}`))
    }
    await afterFailure(job, error)
  }

  return async (round: string): Promise<void> => {
    for (let job = await takeReadingJob(db, round); job; job = await takeReadingJob(db, round)) {
      if (!job.isOver) await attempt(job)
    }
  }
}
