import { chooseAi } from '../../api/src/choose-ai'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import type { AiPorts } from '../../api/src/integrations/ports'
import { KINDS, MOODS, picked, prismAnswer } from './judge'

export const SECRETS = {
  SARVAM_API_KEY: 'a-very-secret-key',
  SARVAM_CALLBACK_TOKEN: 'a-long-callback-token',
  SARVAM_CALLBACK_URL: 'https://api.anvaya.test/callbacks/speech',
}
export const LINK = 'https://storage.test/private-link'
const CHAT = '/v2/chat/completions'

type Step =
  | 'create'
  | 'upload-link'
  | 'upload'
  | 'start'
  | 'status'
  | 'download-link'
  | 'download'
  | 'speak'
  | 'spell'
  | 'judge'
  | 'dictate'
  | Reading
type Reading = 'translate' | 'suggest' | 'direct'

interface Sent {
  step: Step
  url: string
  type: string | null
  body: unknown
  /** Whether we would stop waiting for an answer. */
  limited: boolean
}

export interface StandInSarvam {
  ai: AiPorts
  send: typeof fetch
  sent: Sent[]
  steps: () => Step[]
  /** Replaces the good answer to one step. */
  answers: Map<Step, () => Response | Promise<Response>>
  /** The next "finished" message, sent where and how Sarvam was told to. */
  nextCallback: () => Request | null
}

/** Sarvam without the network. It tells the swallowed tooth story, and all goes well unless a test says otherwise. */
export function createStandInSarvam(settings: Record<string, string> = {}): StandInSarvam {
  const sent: Sent[] = []
  const answers = new Map<Step, () => Response | Promise<Response>>()
  const finished: Request[] = []
  let callback = { url: '', auth_token: '' }

  const good: Record<Step, (body: unknown) => unknown> = {
    create: (body) => {
      callback = (body as { callback: typeof callback }).callback
      return { job_id: 'job-1' }
    },
    'upload-link': () => ({ upload_urls: { recording: { file_url: LINK } } }),
    upload: () => null,
    start: () => {
      finished.push(finishedMessage(callback.url, callback.auth_token, '{"job_id":"job-1","job_state":"Completed"}'))
      return {}
    },
    status: () => ({
      job_state: 'Completed',
      job_details: [{ state: 'Success', outputs: [{ file_name: '0.json' }] }],
    }),
    'download-link': () => ({ download_urls: { '0.json': { file_url: LINK } } }),
    download: () => heard('உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.'),
    speak: () => ({ audios: [btoa('some sound')] }),
    spell: () => ({ transliterated_text: 'pal' }),
    translate: modelReading,
    suggest: modelReading,
    direct: modelReading,
    // For the check before others hear it. Started, looked at and forgotten all get this.
    dictate: () => ({
      ...{ job_id: 'heard-1', job_state: 'Completed' },
      result: { transcript: 'என் பல் காணாமல் போச்சு', usage: { audio_duration_s: 4 } },
    }),
    judge: (body) => prismAnswer(body, { kind: picked(KINDS, 'memory'), mood: picked(MOODS, 'gentle') }),
  }

  const send: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    const step = stepOf(url, init?.method ?? 'GET', body)
    const type = new Headers(init?.headers).get('content-type')
    sent.push({ step, url, type, body, limited: init?.signal instanceof AbortSignal })
    return (await answers.get(step)?.()) ?? Response.json(good[step](body))
  }

  return {
    ai: chooseAi({ ...SECRETS, AI: 'sarvam', ...settings }, send),
    send,
    sent,
    steps: () => sent.map(({ step }) => step),
    answers,
    nextCallback: () => finished.shift() ?? null,
  }
}

export function finishedMessage(url: string, token: string | null, body: string): Request {
  const headers = new Headers(token === null ? {} : { 'x-sarvam-job-callback-token': token })
  return new Request(url, { method: 'POST', headers, body })
}

/** What Sarvam hears, half a second for each word. */
export function heard(text: string) {
  const words = text.split(' ').map((word, i) => ({ text: word, start: i / 2, end: (i + 1) / 2 }))
  return { language_code: 'ta-IN', words }
}

export function chatAnswer(content: string, finish = 'stop') {
  return { choices: [{ finish_reason: finish, message: { content } }] }
}

/** What a well-behaved model says about the tooth story, whichever of the three readings it is asked for. */
export function modelReading(body: unknown) {
  const answers: Record<Reading, () => string> = {
    translate: () => JSON.stringify(askedToTranslate(body).map((line) => `In English: ${line}`)),
    suggest: () => '{"words":[{"word":1,"meaning":"tooth"}],"nextQuestion":"What did Paati say?"}',
    // Prism judges the mood, so what this says about it changes nothing.
    direct: () => JSON.stringify({ kind: 'memory', mood: 'sad', scenes: TOOTH_SHOW.scenes }),
  }
  return chatAnswer(answers[readingOf(messagesIn(body).system)]())
}

export function messagesIn(body: unknown): { system: string; user: string } {
  const { messages } = body as { messages: { role: string; content: string }[] }
  const said = (role: string) => messages.find((message) => message.role === role)?.content ?? ''
  return { system: said('system'), user: said('user') }
}

export function askedToTranslate(body: unknown): string[] {
  return (JSON.parse(messagesIn(body).user) as { translate: string[] }).translate
}

/** Jobs with an address of their own. */
const JOBS = new Map<string, Step>([
  ['/text-to-speech', 'speak'],
  ['/transliterate', 'spell'],
  ['/v2/systemone', 'judge'],
])

function stepOf(url: string, method: string, body: unknown): Step {
  if (!url.startsWith('https://api.sarvam.ai')) return method === 'PUT' ? 'upload' : 'download'
  const path = new URL(url).pathname
  if (path === CHAT) return readingOf(messagesIn(body).system)
  const job = JOBS.get(path)
  if (job) return job
  if (path.startsWith('/v2/dictate/')) return 'dictate'
  if (path.endsWith('/upload-files')) return 'upload-link'
  if (path.endsWith('/download-files')) return 'download-link'
  if (path.endsWith('/start')) return 'start'
  return path.endsWith('/status') ? 'status' : 'create'
}

function readingOf(system: string): Reading {
  if (system.includes('nextQuestion')) return 'suggest'
  return system.includes('"scenes"') ? 'direct' : 'translate'
}
