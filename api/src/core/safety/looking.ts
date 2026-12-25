import type { PersonId } from '@anvaya/shared'
import { signedWith } from '../../access/secret-token'
import type { CopiesPort, TemporaryPicture } from '../../integrations/copies-port'
import { AiFailed } from '../../integrations/ports'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { STILL_LISTENING } from '../../integrations/safety-port'
import type { Part, SafetyPort } from '../../integrations/safety-port'
import { createLooks } from './looks'
import { createSafetyMoney } from './money'
import type { SafetyLimits } from './money'
import { CANT_BE_OPENED, verdictOf } from './rules'
import type { Verdict } from './rules'
import type { SharedFile, Thing } from './things'

export interface LookingNeeds extends SafetyLimits {
  db: DatabasePort
  files: Pick<FilesPort, 'read'>
  safety: SafetyPort
  copies: CopiesPort
  linkSecret: string
}

/** We are still making the copy that others may see. */
export class NotCleanedYet extends Error {
  override readonly name = 'NotCleanedYet'
}

const FINE: Verdict = { verdict: 'fine', about: null, help: false, sure: 0 }
/** A bigger file is known by its place, because reading all of it would take a Worker's whole memory. */
const READ_UP_TO_BYTES = 12_000_000
/** Set aside before the length is known. It is corrected as soon as it is. */
const BYTES_A_MINUTE = { voice: 240_000, video: 4_000_000 }

/** Looks at each part of a thing, and pays for each only once. Stops at the first that isn't fine. */
export function createLooking({ db, files, safety, copies, linkSecret, ...limits }: LookingNeeds) {
  const looks = createLooks(db)
  const money = createSafetyMoney(db, limits)
  const { prices } = safety

  const lookAt = (payer: PersonId | null, part: Part) =>
    money.pay(payer, part.kind === 'words' ? prices.lookAtWords : prices.lookAtPicture, async () =>
      verdictOf(await safety.look(part)),
    )

  async function printOf({ path, kind, bytes }: SharedFile): Promise<string> {
    const what = bytes > READ_UP_TO_BYTES ? path : hexOf(await digestOf(await files.read(path)))
    return signedWith(linkSecret, `safety/${kind}/${what}`)
  }

  async function hear(payer: PersonId | null, file: SharedFile, print: string, jobId: string | null): Promise<Verdict> {
    const minutes = Math.ceil(file.bytes / BYTES_A_MINUTE[file.kind === 'video' ? 'video' : 'voice']) || 1
    const listen = () => safety.listen(file, { jobId, started: (id) => looks.noteListening(print, id) })
    const paid = minutes * prices.listenPerMinute
    try {
      const { text, seconds } = await (jobId === null ? money.pay(payer, paid, listen) : listen())
      const cost = Math.ceil((seconds * prices.listenPerMinute) / 60)
      await money.correct(payer, cost - paid)
      return text.trim() === '' ? FINE : await lookAt(payer, { kind: 'words', text })
    } catch (error) {
      if (!(error instanceof AiFailed && error.name === STILL_LISTENING)) await looks.noteListening(print, null)
      throw error
    }
  }

  async function lookAtFile(payer: PersonId | null, file: SharedFile): Promise<Verdict> {
    if (file.status === 'waiting') throw new NotCleanedYet()
    if (file.status === 'refused') return CANT_BE_OPENED
    const print = await printOf(file)
    const seePicture = (picture: TemporaryPicture | null) =>
      picture ? lookAt(payer, { kind: 'picture', picture }) : Promise.resolve(CANT_BE_OPENED)
    return looks.once(print, async (jobId) => {
      if (file.kind === 'voice' || file.kind === 'voice_sample') return hear(payer, file, print, jobId)
      if (file.kind !== 'video') return seePicture(await copies.smaller(file.path))
      const stills = jobId === null ? await copies.stills(file.path) : []
      if (!stills || (jobId === null && stills.length === 0)) return CANT_BE_OPENED
      const seen = await untilNotFine(stills.map((still) => () => seePicture(still)))
      return seen.verdict === 'fine' ? hear(payer, file, print, jobId) : seen
    })
  }

  return {
    forgetOldDays: money.forgetOldDays,

    at: ({ author: payer, words, files: shared }: Thing): Promise<Verdict> =>
      untilNotFine([
        ...words.map((text) => async () => {
          const print = await signedWith(linkSecret, `safety/words/${text}`)
          return looks.once(print, () => lookAt(payer, { kind: 'words', text }))
        }),
        ...shared.map((file) => () => lookAtFile(payer, file)),
      ]),
  }
}

async function untilNotFine(looks: (() => Promise<Verdict>)[]): Promise<Verdict> {
  let help = false
  for (const look of looks) {
    const seen = await look()
    help ||= seen.help
    if (seen.verdict !== 'fine') return { ...seen, help }
  }
  return { ...FINE, help }
}

const digestOf = async (content: ReadableStream) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', await new Response(content).arrayBuffer()))
const hexOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
