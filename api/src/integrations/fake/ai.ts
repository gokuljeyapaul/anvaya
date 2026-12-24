import type { Transcript } from '@anvaya/shared'
import type { AiPorts } from '../ports'

const CALLBACK_TOKEN = 'callback-secret'
const WORD_MS = 500

/** The swallowed tooth, as the speech service would return it. */
export const TOOTH_STORY: Transcript = {
  language: 'ta-IN',
  words: 'உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.'
    .split(' ')
    .map((text, i) => ({ text, startMs: i * WORD_MS, endMs: (i + 1) * WORD_MS })),
}

export interface FakeAi extends AiPorts {
  /** Every paid call made, in order. */
  calls: string[]
  /** Names of the calls that should fail. */
  broken: Set<string>
  /** What the speech service hears. */
  transcript: Transcript
  /** The speech service's next "finished" message, or null when nothing is waiting. */
  nextCallback: () => Request | null
}

/** Predictable answers, no network and no cost. */
export function createFakeAi(): FakeAi {
  const finished: string[] = []

  const answer = <T>(name: string, value: T): Promise<T> => {
    fake.calls.push(name)
    return fake.broken.has(name) ? Promise.reject(new Error(`${name} is down: உன் பல்`)) : Promise.resolve(value)
  }

  const fake: FakeAi = {
    calls: [],
    broken: new Set(),
    transcript: TOOTH_STORY,
    nextCallback: () => {
      const jobId = finished.shift()
      return jobId === undefined ? null : callback(jobId, CALLBACK_TOKEN)
    },
    prices: {
      transcribePerMinute: 49,
      translatePerThousandCharacters: 200,
      transliteratePerThousandCharacters: 200,
      readAloudPerThousandCharacters: 200,
      readStory: 100,
    },
    speech: {
      async startTranscription() {
        const job = await answer('transcribe', { jobId: crypto.randomUUID() })
        finished.push(job.jobId)
        return job
      },
      async readCallback(request) {
        if (request.headers.get('x-callback-token') !== CALLBACK_TOKEN) return null
        return ((await request.json()) as { jobId: string }).jobId
      },
      fetchTranscript: () =>
        fake.broken.has('fetch') ? Promise.reject(new Error('fetch is down')) : Promise.resolve(fake.transcript),
    },
    voice: {
      readAloud: () => answer('read_aloud', { audio: new ArrayBuffer(8), contentType: 'audio/wav' }),
    },
    language: {
      translate: ({ text, to }) => answer('translate', `[${to}] ${text}`),
      transliterate: ({ text }) => answer('transliterate', `roman(${text})`),
    },
    story: {
      suggest: () =>
        answer('suggest', {
          words: [
            { word: 1, meaning: 'tooth' },
            { word: 999, meaning: 'a word he never said' },
          ],
          nextQuestion: 'What did Paati say?',
        }),
      direct: () => answer('direct', []),
    },
  }
  return fake
}

export function callback(jobId: string, token: string): Request {
  return new Request('https://api.anvaya.test/callbacks/speech', {
    method: 'POST',
    headers: { 'x-callback-token': token },
    body: JSON.stringify({ jobId }),
  })
}
