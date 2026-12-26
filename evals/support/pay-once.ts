import { PLAYED_BACK, written } from '../../tests/support/recorded'
import { fingerprint, jobIdOf, keep, notebook } from './asked'
import type { Asked, AskedFile } from './asked'
import type { Purse } from './purse'
import { costOfThinking, measure, priceOf, PRODUCTS, stepOf } from './steps'
import type { Step } from './steps'
import { PER_SECOND_DICTATED } from './cost'

/** Paid for, perhaps, and the answer never came. Only `--ask-lost` asks it again. */
export class Lost extends Error {
  override name = 'Lost'
}

const HEARING: Step[] = ['create', 'links', 'upload', 'hear']
/** Everything heard afterwards depends on it. */
const MAKES_SOUND: Step[] = ['say', 'clone']
/** Sarvam didn't start, so it is free. After a 408 nobody knows. */
const isRefusal = (status: number) => status >= 400 && status < 500 && status !== 408

/** There was nobody to connect to, so nothing was asked. */
const neverLeft = (error: unknown) =>
  error instanceof TypeError &&
  ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(String((error.cause as { code?: string } | undefined)?.code))

function afterPaying(step: Step, { status, content, isReadable }: Answer): Partial<Asked> {
  if (isRefusal(status)) return { state: 'refused', paise: 0, status }
  const isGood = status < 400 && isReadable && (content !== null || step === 'hear')
  const paise = step === 'think' && isGood ? costOfThinking(content) : null
  // Whatever else came may still be of use to a person.
  return { state: isGood ? 'answered' : 'sent', status, answer: content, ...(paise === null ? {} : { paise }) }
}

interface Given {
  job: string
  id: string
  purse: Purse
  askLost: boolean
}

/**
 * Saves every answer the moment it arrives, and plays it back instead of asking again. A paid request is sent once,
 * whatever happens to it.
 */
export function payOnce({ job, id, purse, askLost }: Given): typeof fetch {
  const book = notebook(job, id)
  let sound = ''
  let hearing = ''
  let uploaded: Uint8Array | null = null
  let found: Answer | null = null

  return async (input, init = {}) => {
    const { url, step, question } = await whatIsAsked(input, init)
    if (step === 'create') hearing = fingerprint(sound, question)
    const key = keyFor(step, question)
    const known = book.latest(step, key)
    const send = () => fetch(input, init)

    if (HEARING.includes(step) && hasStarted()) return playBack(step, known?.asked)
    if (PRODUCTS[step]) return pay(step, key, known, send, init.body)
    if (!HEARING.includes(step) && known) return playBack(step, known.asked)
    uploaded = soundIn(init.body) ?? uploaded
    return look(step, key, url, await answerTo(step, send))
  }

  /** Even if we never heard that it started: looking is free, and starting another isn't. */
  function hasStarted(): boolean {
    const state = book.latest('hear', keyFor('hear', ''))?.asked.state
    return state === 'answered' || (state === 'sent' && !askLost)
  }

  function keyFor(step: Step, question: string): string {
    if (HEARING.includes(step) || ['hearing', 'found', 'heard'].includes(step)) return fingerprint(hearing, step)
    const key = fingerprint(step === 'dictate' ? sound : '', question)
    if (MAKES_SOUND.includes(step)) sound = key
    return key
  }

  async function pay(
    step: Step,
    key: string,
    known: AskedFile | null,
    send: () => Promise<Response>,
    body: unknown,
  ): Promise<Response> {
    if (known?.asked.state === 'answered') return playBack(step, known.asked)
    if (known?.asked.state === 'sent' && !askLost) throw new Lost(`${PRODUCTS[step] ?? step} may have been paid`)
    await measure(body)
    const paise = priceOf(step, body, uploaded)
    purse.allow(paise)
    const asked = book.begin(step, key, paise)
    try {
      const answer = await answerTo(step, send)
      keep(asked, afterPaying(step, answer))
      return responseOf(answer)
    } catch (error) {
      if (neverLeft(error)) keep(asked, { state: 'refused', paise: 0 })
      throw error
    } finally {
      // If something is wrong with the connection, the next answer would be lost too.
      if (asked.asked.state === 'sent')
        purse.close('An answer that may be paid for was lost, so nothing more is bought.')
    }
  }

  /** Free. Only an answer that will not change any more is worth keeping. */
  function look(step: Step, key: string, url: string, answer: Answer): Response {
    const { status, content, isReadable } = answer
    const save = (which: Step, kept: Answer) => {
      keep(book.begin(which, keyFor(which, ''), 0), { state: 'answered', status: kept.status, answer: kept.content })
    }
    if (step === 'found') found = answer
    if (!isReadable || status >= 400) return responseOf(answer)
    if (step === 'heard') {
      if (found) save('found', { ...found, content: withMadeUpLinks(found.content, 'outputs/transcript') })
      save('heard', answer)
    } else if (isFinal(step, answer)) {
      const kept = step === 'links' ? withMadeUpLinks(content, 'recording') : content
      keep(book.begin(step, key, 0), { state: 'answered', status, answer: kept })
    }
    if (step === 'letter') settle(url, content)
    return responseOf(answer)
  }

  /** Dictate says what a letter cost once it is written. A failed one is free, and may be asked again. */
  function settle(url: string, content: unknown): void {
    const { job_state: state, result } = content as DictateJob
    const start = book
      .all('dictate')
      .findLast(({ asked }) => jobIdOf(asked) === decodeURIComponent(url.split('/').at(-1) ?? ''))
    if (!start) return
    if (state === 'Failed') keep(start, { state: 'failed', paise: 0, isOver: true })
    if (state !== 'Completed') return
    const seconds = result?.usage?.audio_duration_s
    keep(start, { isOver: true, ...(typeof seconds === 'number' ? { paise: seconds * PER_SECOND_DICTATED } : {}) })
  }
}

async function whatIsAsked(input: Parameters<typeof fetch>[0], { method = 'GET', body }: RequestInit) {
  const url = input instanceof Request ? input.url : String(input)
  return { url, step: stepOf(method, url), question: [method, url, await written(body)].join(' ') }
}
const soundIn = (body: unknown) => (body instanceof ArrayBuffer ? new Uint8Array(body) : null)

interface DictateJob {
  job_state?: string
  result?: { usage?: { audio_duration_s?: unknown } } | null
}
const STILL_GOING = ['Accepted', 'Pending', 'Running', 'pending', 'running']
function isFinal(step: Step, { status, content }: Answer): boolean {
  if (step === 'forget' || step === 'found') return false
  const { job_state: state, status: progress } = (content ?? {}) as { job_state?: string; status?: string }
  if (step === 'letter') return state === 'Completed'
  if (step === 'hearing') return state === 'Completed'
  if (step === 'reading') return progress !== undefined && !STILL_GOING.includes(progress)
  return status < 300
}

interface Answer {
  status: number
  content: unknown
  /** An error page isn't. */
  isReadable: boolean
}

async function answerTo(step: Step, send: () => Promise<Response>): Promise<Answer> {
  const response = await send()
  const text = await response.text()
  // Storage says nothing useful, in whatever form it likes.
  if (text === '' || step === 'upload') return { status: response.status, content: null, isReadable: true }
  try {
    return { status: response.status, content: JSON.parse(text) as unknown, isReadable: true }
  } catch {
    return { status: response.status, content: text, isReadable: false }
  }
}

/** Something unreadable counts as a server that broke, which is what it is. */
function responseOf({ status, content, isReadable }: Answer): Response {
  if (!isReadable) return Response.json(null, { status: status < 500 ? 502 : status })
  return status === 204 ? new Response(null, { status }) : Response.json(content, { status })
}

function playBack(step: Step, asked: Asked | undefined): Response {
  // Nothing we read is in it, and we may never have heard back.
  if (step !== 'hear' && !asked) throw new Lost(`What Sarvam said to "${step}" is gone`)
  const { status, answer } = step === 'hear' || !asked ? { status: null, answer: {} } : asked
  const response = responseOf({ status: status ?? 200, content: answer, isReadable: true })
  response.headers.set(PLAYED_BACK, 'yes')
  return response
}

/** Every link gets a made-up name that the recorder knows. The rest of an answer is cleaned when it is kept. */
function withMadeUpLinks(content: unknown, name: string): unknown {
  return JSON.parse(JSON.stringify(content), (key, value: unknown) =>
    key === 'file_url' ? `https://storage.test/${name}` : value,
  ) as unknown
}
