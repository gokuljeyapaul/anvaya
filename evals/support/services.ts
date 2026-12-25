import { existsSync, mkdirSync } from 'node:fs'
import type { Language, Transcript } from '@anvaya/shared'
import { NotRecorded, recordedService } from '../../tests/support/recorded'
import { chooseAi } from '../../api/src/choose-ai'
import type { AiPorts, SpeechPort } from '../../api/src/integrations/ports'
import { metered } from './cost'
import { createJudge } from './judge'
import type { Judge } from './judge'

/** Sarvam is what families get. Ollama only shows that the scoring works. */
export type Provider = 'sarvam' | 'ollama'

export interface Services {
  ai: AiPorts
  judge: Judge
  /** Sends a recording and waits for what was heard. */
  hear: (input: { audio: Uint8Array<ArrayBuffer>; language: Language }) => Promise<Transcript>
  recording: boolean
}

interface Asking {
  provider: Provider
  job: string
  id: string
  /** Ask the real service, not the recording. */
  askProvider: boolean
  askJudge: boolean
}

/** `not judged yet` costs nothing to put right. The other two need the provider. */
export type Missing = 'not recorded yet' | 'out of date' | 'not judged yet'
export type Outcome<T> = { result: T } | { missing: Missing }

/** Different from the names in the tests: what was said in that recording was never written down, so it can't be scored. */
const NAMES = ['Arjun', 'Appa', 'Paati']
const SECONDS_3 = 3000
const HERE = import.meta.url
const TESTS_FOLDER = new URL('../../tests/recorded/', HERE)
/** The network layer swaps in the real keys. Nothing listens at the callback address. */
const SETTINGS = {
  sarvam: {
    AI: 'sarvam',
    SARVAM_API_KEY: 'swapped-on-the-way',
    SARVAM_CALLBACK_TOKEN: 'never-used',
    SARVAM_CALLBACK_URL: 'https://api.anvaya.test/callbacks/speech',
  },
  ollama: { AI_STORY: 'ollama', OLLAMA_API_KEY: 'swapped-on-the-way', OLLAMA_MODEL: 'gpt-oss:20b' },
}

/** The app's own code, answered from a recording. Each case has its own files, so one can be asked again alone. */
export async function withServices<T>(asking: Asking, work: (services: Services) => Promise<T>): Promise<Outcome<T>> {
  const { provider, job, id, askProvider, askJudge } = asking
  const own = new URL(`../recorded/${provider}/${job}/`, HERE)
  const isOwn = existsSync(new URL(`${id}.json`, own))
  const answers =
    isOwn || askProvider
      ? recordingIn(own, id, askProvider)
      : recordedService(provider, { folder: TESTS_FOLDER, recording: false })
  const verdicts = recordingIn(new URL(`../recorded/judge-of-${provider}/${job}/`, HERE), id, askJudge)
  const ai = chooseAi(SETTINGS[provider], allowed(asking, answers.send))

  const judged = { asked: false }
  try {
    const result = await work({
      ai,
      judge: (...question) => {
        judged.asked = true
        return createJudge(verdicts.send)(...question)
      },
      recording: askProvider,
      hear: async ({ audio, language }) => {
        const stream = new Blob([audio]).stream()
        const { jobId } = await ai.speech.startTranscription({ audio: stream, language, names: NAMES })
        return askProvider ? whenReady(ai.speech, jobId) : ai.speech.fetchTranscript(jobId)
      },
    })
    // Only after everything worked, so a bad connection never replaces a good recording.
    answers.save()
    if (judged.asked) verdicts.save()
    return { result }
  } catch (error) {
    if (!(error instanceof NotRecorded)) throw error
    if (judged.asked) return { missing: 'not judged yet' }
    return { missing: isOwn ? 'out of date' : 'not recorded yet' }
  }
}

function allowed({ provider, job, askProvider }: Asking, send: typeof fetch): typeof fetch {
  const checked = job === 'judging' ? onlyPrism(send) : send
  return provider === 'sarvam' && askProvider ? metered(checked) : checked
}

/** Judging has a budget for Sarvam Prism alone, so nothing dearer can be asked by mistake. */
function onlyPrism(send: typeof fetch): typeof fetch {
  return (input, init) => {
    const model = typeof init?.body === 'string' ? (JSON.parse(init.body) as { model?: string }).model : undefined
    if (model !== 'sarvam-prism') return Promise.reject(new Error('Judging may ask only Sarvam Prism'))
    return send(input, init)
  }
}

function recordingIn(folder: URL, id: string, recording: boolean): ReturnType<typeof recordedService> {
  if (recording) mkdirSync(folder, { recursive: true })
  if (recording || existsSync(new URL(`${id}.json`, folder))) {
    return recordedService(id, { folder, recording, keepSound: false })
  }
  const send = () => Promise.reject(new NotRecorded(id))
  return { send, recording: false, save: () => undefined }
}

async function whenReady(speech: SpeechPort, jobId: string): Promise<Transcript> {
  for (let tries = 0; tries < 30; tries++) {
    await new Promise((resolve) => setTimeout(resolve, SECONDS_3))
    const transcript = await speech.fetchTranscript(jobId).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'TranscriptionFailed') return null
      throw error
    })
    if (transcript) return transcript
  }
  throw new Error('Nothing was written down in time')
}
