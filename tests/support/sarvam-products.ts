import { chooseAi } from '../../api/src/choose-ai'
import type { AiPorts } from '../../api/src/integrations/ports'
import { withForm } from './forms'
import { SECRETS } from './sarvam'

const API = 'https://api.sarvam.ai'
type Step = 'dictate' | 'dictated' | 'forget' | 'parse' | 'status' | 'results' | 'translate' | 'clone' | 'unknown'
type Answer = (sent: Sent, times: number) => Response | Promise<Response>

export interface Sent {
  step: Step
  method: string
  url: string
  /** The parts of a form, in order. */
  form: [name: string, value: string | File][]
  json: Record<string, unknown>
  headers: Headers
  /** Whether we would stop waiting for an answer. */
  limited: boolean
}

/** Every request that costs money. Asking how a job is going is free. */
const PAID = new Set<Step>(['dictate', 'parse', 'translate', 'clone'])

const STEPS: [method: string, path: RegExp, step: Step][] = [
  ['POST', /^\/v2\/dictate\/jobs$/, 'dictate'],
  ['GET', /^\/v2\/dictate\/jobs\/letter-1$/, 'dictated'],
  ['DELETE', /^\/v2\/dictate\/jobs\/letter-1$/, 'forget'],
  ['POST', /^\/doc-ai\/v1\/job\/parse$/, 'parse'],
  ['GET', /^\/doc-ai\/v1\/job\/pages-1\/status$/, 'status'],
  ['GET', /^\/doc-ai\/v1\/job\/pages-1\/results$/, 'results'],
  ['POST', /^\/translate$/, 'translate'],
  ['POST', /^\/voices\/clone$/, 'clone'],
]

export const LETTER = 'Dear Meera, the mangoes came on 14 May.'

/** Sarvam's other products without the network, answering as docs.sarvam.ai said on 25 December 2026. */
export function createStandInProducts(settings: Record<string, string> = {}) {
  const sent: Sent[] = []
  const answers = new Map<Step, Answer>()
  const good: Record<Step, Answer> = {
    dictate: () => Response.json({ job_id: 'letter-1', job_state: 'Accepted' }, { status: 202 }),
    dictated: () => Response.json(dictated()),
    forget: () => new Response(null, { status: 204 }),
    parse: () => Response.json({ job_id: 'pages-1', status: 'pending', run_id: 'run-1' }, { status: 201 }),
    status: () => Response.json({ job_id: 'pages-1', status: 'completed', pipeline: 'digitise' }),
    results: () => Response.json(parsed([[block(LETTER)]])),
    translate: ({ json }) =>
      Response.json({
        request_id: 'r',
        translated_text: `[${String(json.target_language_code)}] ${String(json.input)}`,
      }),
    clone: () => {
      const audio = btoa('ID3 some sound')
      return Response.json({ request_id: 'r', audio_b64: audio, audio })
    },
    unknown: () => Response.json({ error: { code: 'not_found_error' } }, { status: 404 }),
  }

  const send: typeof fetch = async (input, given) => {
    const init = await withForm(given)
    const url = input instanceof Request ? input.url : String(input)
    const { method = 'GET', body } = init
    const one: Sent = {
      step: stepOf(method, url),
      method,
      url,
      form: body instanceof FormData ? [...body.entries()] : [],
      json: typeof body === 'string' ? (JSON.parse(body) as Record<string, unknown>) : {},
      headers: new Headers(init.headers),
      limited: init.signal instanceof AbortSignal,
    }
    sent.push(one)
    const times = sent.filter(({ step }) => step === one.step).length
    return (answers.get(one.step) ?? good[one.step])(one, times)
  }

  const ai: AiPorts = chooseAi({ ...SECRETS, AI: 'sarvam', ...settings }, send)
  return {
    ai,
    sent,
    /** Replaces the good answer to one step. */
    answers,
    steps: () => sent.map(({ step }) => step),
    paid: () => sent.filter(({ step }) => PAID.has(step)),
  }
}

function stepOf(method: string, url: string): Step {
  const path = url.startsWith(API) ? url.slice(API.length) : ''
  return STEPS.find(([how, where]) => how === method && where.test(path))?.[2] ?? 'unknown'
}

/** One field of a form. Undefined when it wasn't sent. */
export function field({ form }: Sent, name: string): string | File | undefined {
  return form.find(([one]) => one === name)?.[1]
}

export function filesIn({ form }: Sent): File[] {
  return form.map(([, value]) => value).filter((value) => value instanceof File)
}

/** Everything sent that a person could read, without the sound or the pictures. */
export function wordsSent({ url, form, json, headers }: Sent): string {
  const fields = form.map(([name, value]) => `${name}=${value instanceof File ? `${value.name} ${value.type}` : value}`)
  return [url, ...fields, JSON.stringify(json), ...[...headers].flat()].join('\n')
}

interface Section {
  text: string
  degraded: string | null
}

/** A finished dictation. */
export function dictated(text = LETTER, sections: Section[] = [{ text, degraded: null }]) {
  const degraded = sections.find((one) => one.degraded !== null)?.degraded ?? null
  const usage = { audio_duration_s: 8.4, words: 9, llm_input_tokens: 5749, llm_output_tokens: 52 }
  const result = { model: 'dictate-v1-2026-11-04', transcript: `um ${text}`, text, language_code: 'en-IN' }
  return {
    job_id: 'letter-1',
    job_state: 'Completed',
    error: null,
    result: { ...result, degraded, corrections: [], segments: [], sections, usage },
  }
}

export const block = (text: string, layoutTag = 'paragraph', order = 1) => ({
  block_id: `b${String(order)}`,
  text,
  layout_tag: layoutTag,
  reading_order: order,
})

/** What was read: for each picture its blocks, or null when that picture failed. */
export function parsed(pictures: (ReturnType<typeof block>[] | null)[], names: string[] = []) {
  const failed = pictures.filter((one) => one === null).length
  return {
    job_id: 'pages-1',
    type: 'digitise',
    status: failed === 0 ? 'completed' : 'partially_completed',
    usage: { pages_total: pictures.length, pages_succeeded: pictures.length - failed, pages_failed: failed },
    documents: pictures.map((blocks, i) => ({
      filename: names[i] ?? `page-${String(i + 1)}.jpg`,
      page_count: 1,
      status: blocks ? 'completed' : 'failed',
      partial: blocks === null,
      warnings: [],
      pages: [{ page_num: 1, status: blocks ? 'completed' : 'failed', blocks: blocks ?? [] }],
    })),
  }
}
