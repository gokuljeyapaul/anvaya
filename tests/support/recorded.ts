import { readFileSync, writeFileSync } from 'node:fs'

const RECORDING = process.env.RECORD === '1'
const TESTS_FOLDER = new URL('../recorded/', import.meta.url)
/** How an MP3 begins. Enough to be recognised as one, and nothing to listen to. */
const START_OF_SOUND = btoa('ID3')

interface Recorded {
  request: string
  status: number
  answer: unknown
}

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
  { folder = TESTS_FOLDER, recording = RECORDING, keepSound = true } = {},
): { send: typeof fetch; recording: boolean; save: () => void } {
  const file = new URL(`${name}.json`, folder)
  const answers = new Map<string, Recorded>(
    recording ? [] : (JSON.parse(readFileSync(file, 'utf8')) as Recorded[]).map((one) => [one.request, one]),
  )
  /** Signed links are private, so a recording holds a harmless one. This finds the real one while recording. */
  const realLinks = new Map<string, string>()

  const send: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    const request = [init?.method ?? 'GET', url, typeof init?.body === 'string' ? init.body : ''].join(' ').trim()
    if (!recording) {
      const known = answers.get(request)
      if (!known) throw new NotRecorded(`Nothing recorded for this request. Run "npm run record". ${request}`)
      return Response.json(known.answer, { status: known.status })
    }
    const response = await fetch(realLinks.get(url) ?? url, withoutCallback(init))
    const answer = withoutSecrets(await response.text(), realLinks)
    answers.set(request, { request, status: response.status, answer: keepSound ? answer : withoutSound(answer) })
    return Response.json(answer, { status: response.status })
  }

  const save = () => {
    if (recording) writeFileSync(file, JSON.stringify([...answers.values()], null, 2) + '\n')
  }
  return { send, recording, save }
}

function withoutSecrets(text: string, realLinks: Map<string, string>): unknown {
  if (text === '') return null
  return JSON.parse(text, (key, value: unknown) => {
    // The model's thinking is long, and nothing reads it.
    if (key === 'reasoning_content' || key === 'reasoning') return undefined
    if (typeof value !== 'string') return value
    if (key === 'file_url') {
      const harmless = `https://storage.test/${value.includes('/outputs/') ? 'transcript' : 'recording'}`
      realLinks.set(harmless, value)
      return harmless
    }
    return value
  }) as unknown
}

function withoutSound(answer: unknown): unknown {
  const hasSound = typeof answer === 'object' && answer !== null && 'audios' in answer
  return hasSound ? { ...answer, audios: [START_OF_SOUND] } : answer
}

/** Sarvam refuses an address that doesn't exist, and nobody is listening at ours yet. */
function withoutCallback(init: RequestInit = {}): RequestInit {
  if (typeof init.body !== 'string') return init
  const body = JSON.parse(init.body) as Record<string, unknown>
  return { ...init, body: JSON.stringify({ ...body, callback: undefined }) }
}
