import { existsSync } from 'node:fs'
import type { Language, Transcript } from '@anvaya/shared'
import { NotRecorded, recordedService } from '../../tests/support/recorded'
import { chooseAi } from '../../api/src/choose-ai'
import { AiFailed } from '../../api/src/integrations/ports'
import type { AiPorts, SpeechPort } from '../../api/src/integrations/ports'
import { askJudge as ask } from '../judges/one-judge'
import type { JudgeName } from '../judges/one-judge'
import { createPanel } from '../judges/panel'
import type { AskOne, Judge } from '../judges/panel'
import type { Topic } from '../judges/questions'
import { kept } from './folders'
import { guarded } from './guard'
import { payOnce } from './pay-once'
import type { Purse } from './purse'
import { recordingIn } from './recording'
import { traced } from './trace'
import type { Trace } from './trace'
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

export interface Asking extends Live {
  /** Which judges passed their exam. */
  mayJudge: () => Promise<(judge: JudgeName, topic: Topic) => boolean>
  provider: Provider
  job: string
  id: string
}

/** `not judged yet` costs nothing to put right. The other two need the provider. */
export type Missing = 'not recorded yet' | 'out of date' | 'not judged yet'
export type Outcome<T> = ({ result: T } | { missing: Missing }) & { traces: Trace[] }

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
  const { provider, job, id, askProvider, askJudge, mayJudge } = asking
  const own = new URL(`${provider}/${job}/`, kept('recorded'))
  const isOwn = existsSync(new URL(`${id}.json`, own))
  const answers =
    isOwn || askProvider
      ? recordingIn(own, id, askProvider, { outside: outside(asking), reuse: provider === 'ollama' })
      : recordedService(provider, { folder: TESTS_FOLDER, recording: false })
  const verdicts = recordingIn(new URL(`judge-of-${provider}/${job}/`, kept('recorded')), id, askJudge, { reuse: true })
  const traces: Trace[] = []
  const ai = chooseAi(SETTINGS[provider], guarded(job, traced(job, answers.send, traces)))

  const toJudges = traced('judges', verdicts.send, traces)

  const judged = { asked: false }
  try {
    const result = await work({
      ai,
      judge: async (...question) => {
        judged.asked = true
        const toOne: AskOne = (...one) => ask(toJudges, ...one)
        return createPanel(toOne, await mayJudge())(...question)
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
    return { result, traces }
  } catch (error) {
    // A useless answer is an answer too. It is paid for, and it must not look as if nobody had asked.
    if (askProvider && isUseless(error)) answers.save()
    if (!(error instanceof NotRecorded)) throw error
    if (judged.asked) return { missing: 'not judged yet', traces }
    return { missing: isOwn ? 'out of date' : 'not recorded yet', traces }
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
