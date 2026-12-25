import type { Language } from '@anvaya/shared'
import { UnusableAnswer } from '../chat'
import { AiFailed } from '../ports'
import type { DictationPort } from '../ports'
import type { CallSarvam } from './client'
import { createPatience } from './patience'
import { typeOf } from './sound'

const JOBS = '/v2/dictate/jobs'
/** Dictate asks for this much between two questions. */
const PAUSE_MS = 5000
const HOPELESS = ['invalid_audio', 'audio_too_long']

interface Job {
  job_state?: string
  error?: { code?: string } | null
  result?: Result | null
}
interface Result {
  text?: unknown
  degraded?: string | null
  sections?: { degraded?: string | null }[]
  usage?: { audio_duration_s?: unknown }
}

/** Dictate removes every "um" and false start, which is what we want and what it does unless told otherwise. */
export function createDictation(call: CallSarvam): DictationPort {
  return {
    async tidy({ audio, language, countSeconds }) {
      const recording = await new Response(audio).arrayBuffer()
      const type = typeOf(recording)
      const form = new FormData()
      form.append('file', new Blob([recording], { type }), `letter.${type.replace('audio/', '')}`)
      form.append('language_code', codeFor(language))

      const { job_id: jobId } = ((await call(JOBS, form)) ?? {}) as { job_id?: unknown }
      if (typeof jobId !== 'string') throw new UnusableAnswer()
      const job = `${JOBS}/${encodeURIComponent(jobId)}`
      try {
        return { text: textIn(await finished(call, job), countSeconds) }
      } finally {
        // Otherwise Sarvam keeps the letter for a week. Failing at this must not lose the letter.
        await call(job, undefined, { method: 'DELETE' }).catch(() => null)
      }
    },
  }
}

/** Only Dictate knows Odia by this code. */
const codeFor = (language: Language) => (language === 'od-IN' ? 'or-IN' : language)

async function finished(call: CallSarvam, path: string): Promise<Result> {
  const job = await createPatience(PAUSE_MS)(async () => {
    const now = (await call(path)) as Job | null
    if (now === null) throw new UnusableAnswer()
    return now.job_state === 'Completed' || now.job_state === 'Failed' ? now : null
  })
  // A second job would be paid for again.
  if (!job) throw new AiFailed('DictationTookTooLong', { charged: true, next: 'give_up' })
  if (job.job_state === 'Failed') {
    const next = HOPELESS.includes(job.error?.code ?? '') ? 'give_up' : 'retry'
    throw new AiFailed('DictationFailed', { charged: false, next })
  }
  if (!job.result) throw new UnusableAnswer()
  return job.result
}

function textIn({ text, degraded, sections = [], usage }: Result, countSeconds?: (seconds: number) => void): string {
  if (typeof text !== 'string') throw new UnusableAnswer()
  const untidied = sections.filter((section) => section.degraded)
  if (degraded || untidied.length > 0) {
    // Those sections are free, and hold every "um".
    const charged = sections.length === 0 || untidied.length < sections.length
    throw new AiFailed('DictationNotTidied', { charged, next: 'retry' })
  }
  if (typeof usage?.audio_duration_s === 'number') countSeconds?.(usage.audio_duration_s)
  if (text.trim() === '') throw new AiFailed('NothingHeard', { charged: true, next: 'give_up' })
  return text
}
