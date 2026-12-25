import {
  PAISE_A_PAGE,
  paiseToThink,
  PER_CHARACTER,
  PER_SECOND_DICTATED,
  PER_SECOND_HEARD,
  PER_TOKEN_IN,
  PER_TOKEN_JUDGED,
  PER_TOKEN_OUT,
} from './cost'
import { secondsOf } from './phone'

export type Step =
  | 'say'
  | 'clone'
  | 'dictate'
  | 'letter'
  | 'forget'
  | 'read'
  | 'reading'
  | 'words'
  | 'translate'
  | 'create'
  | 'links'
  | 'upload'
  | 'hear'
  | 'hearing'
  | 'found'
  | 'heard'
  | 'spell'
  | 'think'
  | 'judge'

const API: [method: string, path: RegExp, step: Step][] = [
  ['POST', /^\/text-to-speech$/u, 'say'],
  ['POST', /^\/voices\/clone$/u, 'clone'],
  ['POST', /^\/v2\/dictate\/jobs$/u, 'dictate'],
  ['GET', /^\/v2\/dictate\/jobs\/[^/]+$/u, 'letter'],
  ['DELETE', /^\/v2\/dictate\/jobs\/[^/]+$/u, 'forget'],
  ['POST', /^\/doc-ai\/v1\/job\/parse$/u, 'read'],
  ['GET', /^\/doc-ai\/v1\/job\/[^/]+\/status$/u, 'reading'],
  ['GET', /^\/doc-ai\/v1\/job\/[^/]+\/results$/u, 'words'],
  ['POST', /^\/translate$/u, 'translate'],
  ['POST', /^\/speech-to-text\/job\/v1$/u, 'create'],
  ['POST', /^\/speech-to-text\/job\/v1\/upload-files$/u, 'links'],
  ['POST', /^\/speech-to-text\/job\/v1\/download-files$/u, 'found'],
  ['POST', /^\/speech-to-text\/job\/v1\/[^/]+\/start$/u, 'hear'],
  ['GET', /^\/speech-to-text\/job\/v1\/[^/]+\/status$/u, 'hearing'],
  ['POST', /^\/transliterate$/u, 'spell'],
  ['POST', /^\/v2\/chat\/completions$/u, 'think'],
  ['POST', /^\/v2\/systemone$/u, 'judge'],
]

/** Every paid step, and what Sarvam calls the product. */
export const PRODUCTS: Partial<Record<Step, string>> = {
  say: 'Bulbul',
  clone: 'Voice cloning',
  dictate: 'Dictate',
  read: 'Document AI',
  translate: 'Sarvam Translate',
  hear: 'Saaras',
  spell: 'Transliterate',
  think: 'Sarvam-105B',
  judge: 'Sarvam Prism',
}

/** Anything we don't know could cost money, so it is never sent. */
export function stepOf(method: string, url: string): Step {
  const { hostname, pathname } = new URL(url)
  // Recordings and transcripts go to and from storage by signed links.
  if (hostname !== 'api.sarvam.ai' && method === 'PUT') return 'upload'
  if (hostname !== 'api.sarvam.ai' && method === 'GET') return 'heard'
  const step = API.find(([how, path]) => how === method && path.test(pathname))?.[2]
  if (!step || hostname !== 'api.sarvam.ai') throw new Error(`Nobody knows the price of ${method} ${pathname}`)
  return step
}

/** Longer than any answer we ask for, when the question doesn't say how long it may be. */
const MOST_TOKENS = 8000

/** What a paid step will cost at most, in paise. `sound` is the recording that was sent just before. */
export function priceOf(step: Step, body: unknown, sound: Uint8Array | null): number {
  if (step === 'hear') return Math.ceil(secondsOf(sound ?? new Uint8Array())) * PER_SECOND_HEARD
  if (step === 'read') return filesIn(body).length * PAISE_A_PAGE
  // How long a letter really was is only known once it is written.
  if (step === 'dictate') return lengthOf(filesIn(body)) * PER_SECOND_DICTATED
  const characters = textIn(body).length
  if (step === 'judge') return characters * PER_TOKEN_JUDGED
  // A letter of an Indian script can be more than one token, but never more than its bytes.
  if (step === 'think') return paiseToThink(longestAnswer(body)) + bytesIn(body) * PER_TOKEN_IN
  return characters * PER_CHARACTER
}

const bytesIn = (body: unknown) => new TextEncoder().encode(textIn(body)).length

function longestAnswer(body: unknown): number {
  const { max_tokens: most } = (typeof body === 'string' ? JSON.parse(body) : {}) as { max_tokens?: unknown }
  return typeof most === 'number' ? most : MOST_TOKENS
}

/** What an answer from Sarvam-105B really cost, by its own count. Null when it doesn't say. */
export function costOfThinking(answer: unknown): number | null {
  const { usage } = (answer ?? {}) as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } }
  const { prompt_tokens: read, completion_tokens: wrote } = usage ?? {}
  return typeof read === 'number' && typeof wrote === 'number' ? read * PER_TOKEN_IN + wrote * PER_TOKEN_OUT : null
}

const sounds = new WeakMap<File, number>()
/** A file in a form can only be read a moment later, so whoever sends it measures it first. */
export async function measure(body: unknown): Promise<void> {
  for (const file of filesIn(body)) {
    if (file.type.startsWith('audio/')) sounds.set(file, secondsOf(await file.bytes()))
  }
}
const lengthOf = (files: File[]) => files.reduce((sum, file) => sum + Math.ceil(sounds.get(file) ?? 0), 0)

const filesIn = (body: unknown) =>
  body instanceof FormData ? [...body.values()].filter((value) => value instanceof File) : []

function textIn(body: unknown): string {
  if (body instanceof FormData) return [body.get('text')].filter((text) => typeof text === 'string').join('')
  if (typeof body !== 'string') return ''
  const { text, input } = JSON.parse(body) as { text?: string; input?: string }
  return text ?? input ?? body
}
