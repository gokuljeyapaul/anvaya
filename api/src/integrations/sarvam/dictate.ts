import type { Language } from '@anvaya/shared'
import { UnusableAnswer } from '../chat'
import { whenStatus } from '../http-failed'
import { AiFailed } from '../ports'
import type { DictationPort } from '../ports'
import { sizedForm } from '../sized'
import type { CallSarvam } from './client'
import { whileOpen } from './sound'

const JOBS = '/v2/dictate/jobs'
const WORKING = ['Accepted', 'Pending', 'Running']
const HOPELESS = ['invalid_audio', 'audio_too_long']

interface Job {
  job_state?: string
  error?: { code?: string } | null
  result?: Result | null
}
export interface Result {
  text?: unknown
  /** Before it was tidied. */
  transcript?: unknown
  degraded?: string | null
  sections?: { degraded?: string | null }[]
  usage?: { audio_duration_s?: unknown }
}

/** Dictate removes every "um" and false start, which is what we want and what it does unless told otherwise. */
export function createDictation(call: CallSarvam): DictationPort {
  return {
    async startTidying({ audio, bytes, language }) {
      return { jobId: await startJob(call, { audio, bytes }, codeFor(language)) }
    },

    async fetchLetter(jobId) {
      const job = await readJob(call, jobId)
      return job.status === 'done' ? { status: 'done', ...letterIn(job.result) } : job
    },

    /** Otherwise Sarvam keeps it for a week. */
    forgetLetter: (jobId) => forgetJob(call, jobId),
  }
}

interface Sound {
  audio: ReadableStream<Uint8Array>
  bytes: number
}

export async function startJob(call: CallSarvam, { audio, bytes }: Sound, language: string): Promise<string> {
  const made = await whileOpen(audio, ({ type, content }) => {
    const file = { name: `letter.${type.replace('audio/', '')}`, type, content, bytes }
    const { body, headers } = sizedForm({ fields: { language_code: language }, file })
    return call(JOBS, body, { headers })
  })
  const { job_id: jobId } = (made ?? {}) as { job_id?: unknown }
  if (typeof jobId !== 'string') throw new UnusableAnswer()
  return jobId
}

export async function readJob(
  call: CallSarvam,
  jobId: string,
): Promise<{ status: 'working' } | { status: 'done'; result: Result }> {
  const job = ((await call(pathOf(jobId)).catch(whenStatus(404, unknownJob))) ?? {}) as Job
  if (WORKING.includes(job.job_state ?? '')) return { status: 'working' }
  if (job.job_state === 'Failed') throw failureOf(job.error?.code)
  if (job.job_state !== 'Completed' || !job.result) throw new UnusableAnswer()
  return { status: 'done', result: job.result }
}

export function forgetJob(call: CallSarvam, jobId: string): ReturnType<DictationPort['forgetLetter']> {
  const forget = call(pathOf(jobId), undefined, { method: 'DELETE' }).then(() => FORGOTTEN)
  return forget.catch(whenStatus(404, () => FORGOTTEN)).catch(whenStatus(409, () => ({ status: 'working' })))
}

const FORGOTTEN = { status: 'forgotten' } as const

const pathOf = (jobId: string) => `${JOBS}/${encodeURIComponent(jobId)}`

/** Only Dictate knows Odia by this code. */
const codeFor = (language: Language) => (language === 'od-IN' ? 'or-IN' : language)

/** Never made, deleted or too old. Sarvam doesn't say which, so it may have been paid for. */
function unknownJob(): never {
  throw new AiFailed('DictationUnknown', { charged: true, next: 'give_up' })
}

/** A failed job is free. */
function failureOf(code = ''): AiFailed {
  const name = code === 'expired' ? 'DictationExpired' : 'DictationFailed'
  return new AiFailed(name, { charged: false, next: HOPELESS.includes(code) ? 'give_up' : 'retry' })
}

function letterIn({ text, degraded, sections = [], usage }: Result): { text: string; seconds: number } {
  const seconds = usage?.audio_duration_s
  if (typeof text !== 'string' || typeof seconds !== 'number') throw new UnusableAnswer()
  const untidied = sections.filter((section) => section.degraded)
  if (degraded || untidied.length > 0) {
    // Those sections are free, and hold every "um".
    const charged = sections.length === 0 || untidied.length < sections.length
    throw new AiFailed('DictationNotTidied', { charged, next: 'retry' })
  }
  if (text.trim() === '') throw new AiFailed('NothingHeard', { charged: true, next: 'give_up' })
  return { text, seconds }
}
