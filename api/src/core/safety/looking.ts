import type { PersonId } from '@anvaya/shared'
import { signedWith } from '../../access/secret-token'
import { AiFailed, STILL_LISTENING } from '../../integrations/ports'
import type { CopiesPort, DatabasePort, FilesPort, Part, SafetyPort, TemporaryPicture } from '../../integrations/ports'
import { createClosedFiles } from './closed-files'
import { createLengths } from './lengths'
import type { MostSeconds } from './lengths'
import { createLooks } from './looks'
import type { Begun } from './looks'
import { createSafetyMoney, FOR_REPORTED, isTooLong, longestMinutes } from './money'
import type { SafetyLimits } from './money'
import { CANT_BE_OPENED, FOUND_BEFORE, verdictOf } from './rules'
import type { Verdict } from './rules'
import { copyOf, fileAt, MOST_AT_ONCE, withoutPrint } from './things'
import type { SharedFile, Thing, Which } from './things'

export interface LookingNeeds extends SafetyLimits, MostSeconds {
  db: DatabasePort
  files: Pick<FilesPort, 'read'>
  safety: SafetyPort
  copies: CopiesPort
  linkSecret: string
  /**
   * What AI writes down of a turn anyway, because its author said yes to that. `text` is null while it is still coming.
   * Null when nobody writes it down, so that we have to listen ourselves.
   */
  writtenDown: (turnId: string) => Promise<{ text: string | null } | null>
  /** How long a voice lasts, that came before anybody counted that. Null when nobody can. */
  countSeconds: (voice: SharedFile) => Promise<number | null>
}

/** Somebody else is just writing down what is said. */
export class NotWrittenYet extends Error {
  override readonly name = 'NotWrittenYet'
}

/** It is longer than we allow, or checking it would take more than one person's share of a day. */
export class TooLongToShare extends Error {
  override readonly name = 'TooLongToShare'
}

/** We are still making the copy that others may see. */
export class NotCleanedYet extends Error {
  override readonly name = 'NotCleanedYet'
}

const FINE: Verdict = { verdict: 'fine', about: null, help: false, sure: 0, intimate: 0 }
/** A bigger file is known by its place, because reading all of it would take a Worker's whole memory. */
const READ_UP_TO_BYTES = 12_000_000
/** The same file can be sent as either. */
const SAME_AS: Partial<Record<SharedFile['kind'], string>> = { page: 'picture', voice_sample: 'voice' }
/** How long a film lasts at least, most of the time. */
const FILM_BYTES_A_MINUTE = 8_000_000

/** Looks at each part of a thing, and pays for each only once. Stops at the first that isn't fine. */
export function createLooking(needs: LookingNeeds) {
  const { db, files, safety, copies, linkSecret } = needs
  const looks = createLooks(db)
  const closed = createClosedFiles(db)
  const money = createSafetyMoney(db, needs)
  const { prices } = safety
  const most = longestMinutes(needs, prices)
  const lengths = createLengths(needs, most)

  const lookAt = (payer: string | null, part: Part) =>
    money.pay(
      payer,
      part.kind === 'words'
        ? { paise: prices.lookAtWords, isForWords: true }
        : { paise: prices.lookAtPicture, isForWords: false },
      async () => verdictOf(await safety.look(part), payer === FOR_REPORTED),
    )

  /** Keeps it, so that its copies are found. */
  async function printOf({ path, kind, bytes }: SharedFile): Promise<string> {
    const what = bytes > READ_UP_TO_BYTES ? path : hexOf(await digestOf(await files.read(path)))
    const print = await signedWith(linkSecret, `safety/${SAME_AS[kind] ?? kind}/${what}`)
    await db.query('update media set print = $2 where path = $1 and print is distinct from $2', [path, print])
    return print
  }

  /**
   * What we counted ourselves is what a voice costs, whatever the service says. Nobody knows how long a film lasts
   * before it was heard. So all that is left of the day is set aside for it, up to the longest, and the rest comes back.
   */
  async function costOf(payer: string | null, { kind, seconds, bytes }: SharedFile): Promise<number> {
    const minutes = Math.ceil(kind === 'video' ? bytes / FILM_BYTES_A_MINUTE : (seconds ?? 0) / 60) || 1
    const paise = kind === 'video' ? await money.left(payer) : 0
    return Math.min(most * prices.listenPerMinute, Math.max(paise, minutes * prices.listenPerMinute))
  }

  async function listen(payer: string | null, file: SharedFile, print: string, begun: Begun): Promise<string> {
    const { jobId } = begun
    const paise = jobId === null ? await costOf(payer, file) : begun.paidToday
    const work = () => safety.listen(file, { jobId, started: (id) => looks.noteListening(print, id, paise ?? 0) })
    try {
      const { text, seconds } = await (jobId === null && paise !== null
        ? money.pay(payer, { paise, isForWords: false }, work)
        : work())
      await looks.noteHeard(print, text)
      const cost = Math.ceil((seconds * prices.listenPerMinute) / 60)
      if (file.kind === 'video' && paise !== null) await money.correct(payer, cost - paise)
      return text
    } catch (error) {
      if (!(error instanceof AiFailed && error.name === STILL_LISTENING)) await looks.noteListening(print, null, 0)
      throw error
    }
  }

  async function hear(payer: string | null, file: SharedFile, print: string, begun: Begun): Promise<Verdict> {
    const text = begun.heard ?? (await listen(payer, file, print, begun))
    return text.trim() === '' ? FINE : lookAt(payer, { kind: 'words', text })
  }

  /**
   * What is known of it already comes first, whatever an earlier look said. What only others
   * reported makes no child case: whoever shares a copy of that may know nothing of it.
   */
  async function lookAtFile(payer: string | null, file: SharedFile, thing: Which & { author: PersonId | null }) {
    if (file.status !== 'ready') return lookInto(payer, file, '')
    const print = await printOf(file)
    const known = await closed.find(print)
    if (known?.isClosed) return known.isFound ? noteFound(file, thing.id, FOUND_BEFORE) : CANT_BE_OPENED
    if (!known) return noteFound(file, thing.id, await lookInto(payer, file, print))
    if (!known.isSuspected) return FINE
    if (await closed.isReportedHere([file.path], thing)) return CANT_BE_OPENED
    return lookStrictly(file, print, thing.id)
  }

  async function lookStrictly(file: SharedFile, print: string, becauseOf: string): Promise<Verdict> {
    const seen = await noteFound(file, becauseOf, await lookInto(FOR_REPORTED, file, `${print}/strict`))
    if (seen.verdict === 'fine') await closed.setSuspected(print, 'suspected')
    return seen
  }

  async function noteFound(file: SharedFile, becauseOf: string, seen: Verdict): Promise<Verdict> {
    if (seen.about === 'child_sexual') await closed.found(file.path, becauseOf)
    return seen
  }

  async function lookInto(payer: string | null, found: SharedFile, print: string): Promise<Verdict> {
    if (found.status === 'waiting') throw new NotCleanedYet()
    const file = isVoice(found) ? { ...found, seconds: found.seconds ?? (await needs.countSeconds(found)) } : found
    // What nobody could count is never paid for by guessing.
    if (file.status === 'refused' || (isVoice(file) && file.seconds === null)) return CANT_BE_OPENED
    if (isVoice(file) && isTooLong(file.seconds, most)) throw new TooLongToShare()
    const seePicture = (picture: TemporaryPicture | null) =>
      picture ? lookAt(payer, { kind: 'picture', picture }) : Promise.resolve(CANT_BE_OPENED)
    return looks.once(print, async (begun) => {
      if (isVoice(file)) return hear(payer, file, print, begun)
      if (file.kind !== 'video') return seePicture(await copies.smaller(file.path))
      // Its pictures come first, so whoever goes on with the sound has found those fine.
      if (begun.jobId !== null || begun.heard !== null) return hear(payer, file, print, begun)
      const stills = await copies.stills(file.path, most * 60)
      if (!stills || stills.length === 0) return CANT_BE_OPENED
      // Each by itself, so that none is paid again when the money ends before the sound.
      return untilNotFine([
        ...stills.map((still) => async () => {
          const ofStill = await signedWith(linkSecret, `safety/still/${hexOf(await digestOf(still.bytes))}`)
          return looks.once(payer === FOR_REPORTED ? `${ofStill}/strict` : ofStill, () => seePicture(still))
        }),
        () => hear(payer, file, print, begun),
      ])
    })
  }

  async function lookAtWords(payer: string | null, text: string): Promise<Verdict> {
    const print = await signedWith(linkSecret, `safety/words/${text}`)
    return looks.once(print, () => lookAt(payer, { kind: 'words', text }))
  }

  /** With a yes to AI, a story is written down once: for this, and for all that is made of it. */
  async function lookAtTurn(payer: string | null, turn: Thing): Promise<Verdict> {
    const { id, files } = turn
    const written = files.length > 0 ? await needs.writtenDown(id) : null
    if (written?.text === null) throw new NotWrittenYet()
    if (written?.text?.trim()) return lookAtWords(payer, written.text)
    return untilNotFine(files.map((file) => () => lookAtFile(payer, file, turn)))
  }

  return {
    lengths,
    /** Null when there is no such file any more. */
    async printAt(path: string): Promise<string | null> {
      const file = await fileAt(db, path)
      return file && printOf(file)
    },
    /** What came before its fingerprint was kept, and is as big. False when there may be more. */
    async findCopies(print: string): Promise<boolean> {
      const others = await withoutPrint(db, print)
      const read = await Promise.allSettled(others.map(printOf))
      return others.length < MOST_AT_ONCE && read.every(({ status }) => status === 'fulfilled')
    },
    /** At a file that somebody reported as sexual with a child. Paid once, however many share it. Null when nobody does. */
    async strictly(print: string, becauseOf: string): Promise<Verdict['verdict'] | 'no answer' | null> {
      const file = await copyOf(db, print)
      if (!file) return null
      return lookStrictly(file, print, becauseOf).then(
        ({ verdict }) => verdict,
        () => 'no answer' as const,
      )
    },
    async at(thing: Thing): Promise<Verdict> {
      if (lengths.isLongStory(thing)) throw new TooLongToShare()
      const { kind, author, payer, words, files: shared } = thing
      const pays = payer ?? author
      return untilNotFine([
        ...words.map((text) => () => lookAtWords(pays, text)),
        ...(kind === 'turn'
          ? [() => lookAtTurn(pays, thing)]
          : shared.map((file) => () => lookAtFile(pays, file, thing))),
      ])
    },
  }
}

const isVoice = ({ kind }: SharedFile) => kind === 'voice' || kind === 'voice_sample'

async function untilNotFine(looks: (() => Promise<Verdict>)[]): Promise<Verdict> {
  let [help, intimate] = [false, 0]
  for (const look of looks) {
    const seen = await look()
    help ||= seen.help
    intimate = Math.max(intimate, seen.intimate)
    if (seen.verdict !== 'fine') return { ...seen, help, intimate }
  }
  return { ...FINE, help, intimate }
}

const digestOf = async (content: ReadableStream | ArrayBuffer) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', await new Response(content).arrayBuffer()))
const hexOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

export type Looking = ReturnType<typeof createLooking>
