import { fingerprint } from '../../evals/support/asked'
import type { Step } from '../../evals/support/steps'
import { PRODUCTS, stepOf } from '../../evals/support/steps'
import { withForm } from './forms'
import { block, parsed } from './sarvam-products'

export const ERROR_PAGE = '<html><body>Bad gateway</body></html>'
/** What can go wrong once. `charged` tells whether a paid request had done its work by then. */
export const TROUBLES = {
  'the connection drops before': () => Promise.reject(new TypeError('fetch failed', { cause: 'reset' })),
  'the connection drops after': () => Promise.reject(new TypeError('fetch failed', { cause: 'reset' })),
  'nobody answers in time': () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
  'a busy server': () => Promise.resolve(new Response('{}', { status: 429 })),
  'a broken server': () => Promise.resolve(new Response('{}', { status: 503 })),
  'an error page': () => Promise.resolve(new Response(ERROR_PAGE, { status: 200 })),
}
export type Trouble = keyof typeof TROUBLES
const NOTHING_DONE: Trouble[] = ['the connection drops before', 'a busy server']

const SIGNED = 'signature=secret-signature'

/** All of Sarvam that the evals use, with a till. Every paid request it accepts is written down, answered or not. */
export function standInSarvam() {
  const paid: string[] = []
  const deleted: string[] = []
  const seen: Step[] = []
  let jobs = 0
  let uploaded = ''
  let plan = (_step: Step, _times: number): Trouble | null => null
  /** Looks before a job is done. */
  let slow = 1
  const looks = new Map<string, number>()
  const isReady = (url: string) => {
    looks.set(url, (looks.get(url) ?? 0) + 1)
    return (looks.get(url) ?? 0) > slow
  }
  const newJob = (kind: string) => `${kind}-${String((jobs += 1))}`

  const good: Record<Step, (url: string, asked: string) => Response> = {
    say: (_url, asked) => Response.json({ audios: [soundOf(asked)] }),
    clone: (_url, asked) => Response.json({ audio_b64: soundOf(asked) }),
    dictate: () => Response.json({ job_id: newJob('letter'), job_state: 'Accepted' }, { status: 202 }),
    letter: (url) => {
      const jobId = url.split('/').at(-1) ?? ''
      if (deleted.includes(jobId)) return Response.json({}, { status: 404 })
      if (!isReady(url)) return Response.json({ job_id: jobId, job_state: 'Running' })
      const result = { text: 'Dear Meera, the mangoes came.', sections: [], usage: { audio_duration_s: 6 } }
      return Response.json({ job_id: jobId, job_state: 'Completed', result })
    },
    forget: (url) => {
      const jobId = url.split('/').at(-1) ?? ''
      if (deleted.includes(jobId)) return Response.json({}, { status: 404 })
      deleted.push(jobId)
      return new Response(null, { status: 204 })
    },
    read: () => Response.json({ job_id: newJob('pages'), status: 'pending' }, { status: 201 }),
    reading: (url) => Response.json({ status: isReady(url) ? 'completed' : 'running' }),
    words: () => {
      const { documents, ...rest } = parsed([[block('Dear Meera')]])
      const picture = { url: `https://uploads.s3.amazonaws.com/some-account/page?X-Amz-Signature=secret-signature` }
      return Response.json({ ...rest, documents: documents.map((one) => ({ ...one, source_file: picture })) })
    },
    translate: () => Response.json({ translated_text: 'Dear Meera' }),
    create: () => Response.json({ job_id: newJob('hearing') }, { status: 202 }),
    links: () => Response.json({ upload_urls: { recording: { file_url: `https://blob.test/up?${SIGNED}` } } }),
    upload: () => new Response('<?xml version="1.0"?>', { status: 201 }),
    hear: () => Response.json({ job_state: 'Pending' }),
    hearing: (url) =>
      Response.json({
        job_state: isReady(url) ? 'Completed' : 'Running',
        job_details: [{ state: 'Success', outputs: [{ file_name: '0.json' }] }],
      }),
    found: () => Response.json({ download_urls: { x: { file_url: `https://blob.test/outputs/0.json?${SIGNED}` } } }),
    heard: () => Response.json({ language_code: 'ta-IN', words: [{ text: 'ராமர்', start: 0, end: 1 }] }),
    spell: () => Response.json({ transliterated_text: 'pal' }),
    think: () => Response.json({}),
    judge: () => Response.json({}),
  }

  const answer: typeof fetch = async (input, init) => {
    const { method = 'GET', body } = await withForm(init)
    const url = input instanceof Request ? input.url : String(input)
    const step = stepOf(method, url)
    seen.push(step)
    const trouble = plan(step, seen.filter((one) => one === step).length)
    const asked = await wordsOf(body)
    if (step === 'upload') uploaded = asked
    if (trouble && NOTHING_DONE.includes(trouble)) return TROUBLES[trouble]()
    if (PRODUCTS[step]) paid.push(`${step} ${step === 'hear' ? uploaded : asked}`)
    const response = good[step](url, asked)
    return trouble ? TROUBLES[trouble]() : response
  }
  return {
    fetch: answer,
    /** Every paid request it did the work for, by what was asked. */
    paid,
    deleted,
    seen,
    plan: (next: typeof plan) => {
      plan = next
    },
    takes: (more: number) => {
      slow = more
    },
  }
}
export type StandIn = ReturnType<typeof standInSarvam>

/** A different sound for every text, as a voice would make. */
const soundOf = (asked: string) => btoa(`ID3${encodeURIComponent(asked)}`)

async function wordsOf(body: unknown): Promise<string> {
  if (body instanceof ArrayBuffer || body instanceof ReadableStream) return new Response(body as BodyInit).text()
  if (!(body instanceof FormData)) return typeof body === 'string' ? body : ''
  const parts = [...body.values()].map(async (one) => (one instanceof File ? fingerprint(await one.text()) : one))
  return (await Promise.all(parts)).join(' ')
}
