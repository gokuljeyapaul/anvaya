import type { Transcript } from '@anvaya/shared'
import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'
import { AiFailed } from '../ports'
import type { SpeechPort } from '../ports'
import { sized } from '../sized'
import { LONGEST_WAIT_MS } from './client'
import type { CallSarvam, SarvamNeeds } from './client'
import { keyterms } from './names'
import { whileOpen } from './sound'

const JOBS = '/speech-to-text/job/v1'
const RECORDING = 'recording'

export interface CallbackSettings {
  callbackUrl: string
  callbackToken: string
}

interface Links {
  upload_urls?: Record<string, { file_url: string }>
  download_urls?: Record<string, { file_url: string }>
}
interface Status {
  job_state: string
  job_details?: { state: string; outputs?: { file_name: string }[] }[]
}
interface Output {
  language_code: Transcript['language']
  words?: { text: string; start: number; end: number }[]
}

/** Saaras v4. Uses batch jobs, because a direct call takes only 30 seconds of sound. */
export function createSpeech(call: CallSarvam, { send, ...callback }: SarvamNeeds & CallbackSettings): SpeechPort {
  return {
    startTranscription: ({ audio, bytes, language, names, beforeStart }) =>
      whileOpen(audio, async ({ type, content }) => {
        const { job_id: jobId } = (await call(JOBS, {
          job_parameters: {
            model: 'saaras:v4',
            mode: 'transcribe',
            language_code: language,
            timestamp_granularity: 'word',
            keyterms: keyterms(names),
          },
          callback: { url: callback.callbackUrl, auth_token: callback.callbackToken },
        })) as { job_id: string }

        const links = (await call(`${JOBS}/upload-files`, { job_id: jobId, files: [RECORDING] })) as Links
        const { headers, ...whole } = sized(content, bytes)
        const uploaded = await send(linkIn(links.upload_urls), {
          method: 'PUT',
          headers: { ...headers, 'content-type': type },
          ...whole,
          signal: AbortSignal.timeout(LONGEST_WAIT_MS),
        })
        if (!uploaded.ok) throw new HttpFailed('SarvamStorage', uploaded.status)

        await beforeStart?.(jobId)
        await call(`${JOBS}/${encodeURIComponent(jobId)}/start`, {})
        return { jobId }
      }),

    async readCallback(request) {
      const token = request.headers.get('x-sarvam-job-callback-token') ?? ''
      if (!(await sameSecret(token, callback.callbackToken))) return null
      const message: unknown = await request.json().catch(() => null)
      const jobId = typeof message === 'object' && message !== null && 'job_id' in message ? message.job_id : null
      return typeof jobId === 'string' ? jobId : null
    },

    async fetchTranscript(jobId) {
      const status = (await call(`${JOBS}/${encodeURIComponent(jobId)}/status`)) as Status
      const files = [finishedFile(status)]
      const links = (await call(`${JOBS}/download-files`, { job_id: jobId, files })) as Links
      const downloaded = await send(linkIn(links.download_urls), { signal: AbortSignal.timeout(LONGEST_WAIT_MS) })
      if (!downloaded.ok) throw new HttpFailed('SarvamStorage', downloaded.status)
      const { language_code: language, words = [] } = (await jsonFrom(downloaded)) as Output
      if (words.length === 0) throw new AiFailed('NothingHeard', { charged: true, next: 'give_up' })
      return {
        language,
        words: words.map(({ text, start, end }) => ({ text, startMs: toMs(start), endMs: toMs(end) })),
      }
    },
  }
}

function finishedFile({ job_state: state, job_details: details = [] }: Status): string {
  const [recording] = details
  const [output] = recording?.outputs ?? []
  if (state !== 'Completed' || recording?.state !== 'Success' || !output) throw new TranscriptionFailed()
  return output.file_name
}

class TranscriptionFailed extends Error {
  override name = 'TranscriptionFailed'
}

const toMs = (seconds: number) => Math.round(seconds * 1000)

function linkIn(links: Record<string, { file_url: string }> = {}): string {
  const [link] = Object.values(links)
  if (!link?.file_url.startsWith('https://')) throw new TranscriptionFailed()
  return link.file_url
}

/** Compares fingerprints, so the time it takes says nothing about how much of a guess was right. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const fingerprint = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  const [left, right] = await Promise.all([fingerprint(a), fingerprint(b)])
  return left.reduce((difference, byte, i) => difference | (byte ^ (right[i] ?? 0)), 0) === 0
}
