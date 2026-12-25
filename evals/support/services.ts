import { existsSync, mkdirSync } from 'node:fs'
import type { Language, Transcript } from '@anvaya/shared'
import { NotRecorded, recordedService } from '../../tests/support/recorded'
import { chooseAi } from '../../api/src/choose-ai'
import { AiFailed } from '../../api/src/integrations/ports'
import type { AiPorts, SpeechPort } from '../../api/src/integrations/ports'
import { kept } from './folders'
import { guarded } from './guard'
import { createJudge } from './judge'
import type { Judge } from './judge'
import { payOnce } from './pay-once'
import type { Purse } from './purse'
import { untilDone } from './until-done'

/** Sarvam is what families get. Ollama only shows that the scoring works. */
export type Provider = 'sarvam' | 'ollama'

export interface Services {
  ai: AiPorts
  judge: Judge
  /** Sends a recording and waits for what was heard. */
  hear: (input: { audio: Uint8Array<ArrayBuffer>; language: Language }) => Promise<Transcript>
  recording: boolean
}

/** Without a purse, Sarvam is never really asked. */
export interface Live {
  /** Ask the real service, not the recording. */
  askProvider: boolean
  askJudge: boolean
  purse?: Purse
  askLost?: boolean
}

interface Asking extends Live {
  provider: Provider
  job: string
  id: string
}

/** `not judged yet` costs nothing to put right. The other two need the provider. */
export type Missing = 'not recorded yet' | 'out of date' | 'not judged yet'
export type Outcome<T> = { result: T } | { missing: Missing }

/** Different from the names in the tests: what was said in that recording was never written down, so it can't be scored. */
const NAMES = ['Arjun', 'Appa', 'Paati']
const HERE = import.meta.url
const TESTS_FOLDER = new URL('../../tests/recorded/', HERE)
/** The network layer swaps in the real keys. Nothing listens at the callback address. */
export const SETTINGS = {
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
  const own = new URL(`${provider}/${job}/`, kept('recorded'))
  const isOwn = existsSync(new URL(`${id}.json`, own))
  const answers =
    isOwn || askProvider
      ? recordingIn(own, id, askProvider, outside(asking))
      : recordedService(provider, { folder: TESTS_FOLDER, recording: false })
  const verdicts = recordingIn(new URL(`judge-of-${provider}/${job}/`, kept('recorded')), id, askJudge)
  const ai = chooseAi(SETTINGS[provider], guarded(job, answers.send))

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
        const recording = new Blob([audio])
        const sound = { audio: recording.stream(), bytes: recording.size }
        const { jobId } = await ai.speech.startTranscription({ ...sound, language, names: NAMES })
        return askProvider ? whenReady(ai.speech, jobId) : ai.speech.fetchTranscript(jobId)
      },
    })
    // Only after everything worked, so a bad connection never replaces a good recording.
    answers.save()
    if (judged.asked) verdicts.save()
    return { result }
  } catch (error) {
    // A useless answer is an answer too. It is paid for, and it must not look as if nobody had asked.
    if (askProvider && isUseless(error)) answers.save()
    if (!(error instanceof NotRecorded)) throw error
    if (judged.asked) return { missing: 'not judged yet' }
    return { missing: isOwn ? 'out of date' : 'not recorded yet' }
  }
}

const isUseless = (error: unknown) =>
  error instanceof AiFailed &&
  /^(NothingHeard|NothingWritten|NotAllPagesRead|ReadingFailed|DictationNotTidied)$/u.test(error.name)

function outside({ provider, job, id, askProvider, purse, askLost = false }: Asking): typeof fetch | undefined {
  if (provider !== 'sarvam' || !askProvider) return undefined
  if (!purse) throw new Error('Asking Sarvam needs a spending limit')
  return payOnce({ job, id, purse, askLost })
}

function recordingIn(
  folder: URL,
  id: string,
  recording: boolean,
  outside?: typeof fetch,
): ReturnType<typeof recordedService> {
  if (recording) mkdirSync(folder, { recursive: true })
  if (recording || existsSync(new URL(`${id}.json`, folder))) {
    return recordedService(id, { folder, recording, keepSound: false, outside })
  }
  const send = () => Promise.reject(new NotRecorded(id))
  return { send, recording: false, save: () => undefined }
}

async function whenReady(speech: SpeechPort, jobId: string): Promise<Transcript> {
  const { transcript } = await untilDone(true, async () => {
    const found = await speech.fetchTranscript(jobId).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'TranscriptionFailed') return null
      throw error
    })
    return found ? { status: 'done' as const, transcript: found } : { status: 'working' as const }
  })
  return transcript
}
