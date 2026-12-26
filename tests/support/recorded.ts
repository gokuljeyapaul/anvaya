import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { withForm } from './forms'
import { harmless } from './harmless'

const RECORDING = process.env.RECORD === '1'
const TESTS_FOLDER = new URL('../recorded/', import.meta.url)
/** How an MP3 begins. Enough to be recognised as one, and nothing to listen to. */
const START_OF_SOUND = btoa('ID3')

interface Recorded {
  request: string
  status: number
  answer: unknown
}

interface Options {
  folder?: URL
  recording?: boolean
  keepSound?: boolean
  /** While recording, ask only what isn't in the recording yet. For what gives the same answer to the same question. */
  reuse?: boolean
  /** How the real service is asked. */
  outside?: typeof fetch
}

/** On an answer that nobody was asked for just now. */
export const PLAYED_BACK = 'x-played-back'

export class NotRecorded extends Error {
  override name = 'NotRecorded'
}

/**
 * Plays back what a real service once answered, so its adapter is tested with no network and no cost.
 * `npm run record` asks the real service again. That costs money, so it is only ever run by hand.
 * The evals keep their recordings in their own folders, and leave out the sound because it is large.
 */
export function recordedService(
  name: string,
  { folder = TESTS_FOLDER, recording = RECORDING, keepSound = true, reuse = false, outside }: Options = {},
): { send: typeof fetch; recording: boolean; save: () => void } {
  const file = new URL(`${name}.json`, folder)
  const known = new Map<string, Recorded>(
    recording && !(reuse && existsSync(file))
      ? []
      : (JSON.parse(readFileSync(file, 'utf8')) as Recorded[]).map((one) => [one.request, one]),
  )
  /** What was needed this time, so a recording never keeps what nobody asks any more. */
  const answers = new Map<string, Recorded>()
  /** Signed links are private, so a recording holds a harmless one. This finds the real one while recording. */
  const realLinks = new Map<string, string>()

  const send: typeof fetch = async (input, given) => {
    const init = await withForm(given)
    const url = input instanceof Request ? input.url : String(input)
    const request = [init.method ?? 'GET', url, await written(init.body)].join(' ').trim()
    const before = known.get(request)
    if (before) {
      answers.set(request, before)
      const response = answerWith(before)
      response.headers.set(PLAYED_BACK, 'yes')
      return response
    }
    if (!recording) throw new NotRecorded(`Nothing recorded for this request. Run "npm run record". ${request}`)
    const response = await (outside ?? fetch)(realLinks.get(url) ?? url, withoutCallback(init))
    const answer = withoutSecrets(await response.text(), realLinks)
    answers.set(request, { request, status: response.status, answer: keepSound ? answer : withoutSound(answer) })
    const fresh = answerWith({ answer, status: response.status })
    if (response.headers.has(PLAYED_BACK)) fresh.headers.set(PLAYED_BACK, 'yes')
    return fresh
  }

  const save = () => {
    if (recording) writeFileSync(file, JSON.stringify([...answers.values()], null, 2) + '\n')
  }
  return { send, recording, save }
}

/** A 204 may not have a body, not even null. */
function answerWith({ status, answer }: Pick<Recorded, 'status' | 'answer'>): Response {
  return status === 204 ? new Response(null, { status }) : Response.json(answer, { status })
}

/** A made voice sounds a little different every time, so only its type counts. A changed picture is a new question. */
export async function written(body: RequestInit['body']): Promise<string> {
  if (!(body instanceof FormData)) return typeof body === 'string' ? body : ''
  const parts = [...body.entries()].map(async ([name, value]) => {
    if (typeof value === 'string') return [name, value]
    if (value.type.startsWith('audio/')) return [name, value.type]
    return [
      name,
      value.type,
      createHash('sha256')
        .update(await value.bytes())
        .digest('hex'),
    ]
  })
  return JSON.stringify(await Promise.all(parts))
}

function withoutSecrets(text: string, realLinks: Map<string, string>): unknown {
  if (text === '') return null
  return JSON.parse(text, (key, value: unknown) => {
    // The model's thinking is long, and nothing reads it.
    if (key === 'reasoning_content' || key === 'reasoning') return undefined
    if (typeof value !== 'string') return value
    if (key === 'file_url') {
      const made = `https://storage.test/${value.includes('/outputs/') ? 'transcript' : 'recording'}`
      realLinks.set(made, value)
      return made
    }
    return harmless(value)
  }) as unknown
}

function withoutSound(answer: unknown): unknown {
  if (typeof answer !== 'object' || answer === null) return answer
  if ('audios' in answer) return { ...answer, audios: [START_OF_SOUND] }
  return 'audio_b64' in answer ? { ...answer, audio_b64: START_OF_SOUND, audio: START_OF_SOUND } : answer
}

/** Sarvam refuses an address that doesn't exist, and nobody is listening at ours yet. */
function withoutCallback(init: RequestInit = {}): RequestInit {
  if (typeof init.body !== 'string') return init
  const body = JSON.parse(init.body) as Record<string, unknown>
  return { ...init, body: JSON.stringify({ ...body, callback: undefined }) }
}
