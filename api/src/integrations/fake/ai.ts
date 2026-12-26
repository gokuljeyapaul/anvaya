import type { Transcript } from '@anvaya/shared'
import { rehearseHelper } from './helper'
import { madeUpSound } from './sound'
import type { AiPorts, Direction } from '../ports'

const CALLBACK_TOKEN = 'callback-secret'
const WORD_MS = 500

/** The swallowed tooth, as the speech service would return it. */
export const TOOTH_STORY: Transcript = {
  language: 'ta-IN',
  words: 'உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.'
    .split(' ')
    .map((text, i) => ({ text, startMs: i * WORD_MS, endMs: (i + 1) * WORD_MS })),
}

/** The swallowed tooth, as the model would direct it. */
export const TOOTH_SHOW: Direction = {
  kind: 'memory',
  mood: 'gentle',
  scenes: [
    {
      fromWord: 0,
      toWord: 3,
      quote: 'உன் பல் காணாமல் போச்சு.',
      place: 'home',
      people: ['child'],
      objects: ['tooth'],
      action: 'vanish',
      imagined: false,
      missingWord: null,
    },
    {
      fromWord: 4,
      toWord: 5,
      quote: 'பாட்டி சிரிச்சா.',
      place: 'home',
      people: ['grandmother'],
      objects: [],
      action: 'laugh',
      imagined: false,
      missingWord: null,
    },
  ],
}

export interface FakeAi extends AiPorts {
  /** What the model makes of a story. */
  direction: Direction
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

  /** Free, so it isn't among the calls. */
  const looking = <T>(name: string, value: T): Promise<T> =>
    fake.broken.has(name) ? Promise.reject(new Error(`${name} is down`)) : Promise.resolve(value)

  const fake: FakeAi = {
    calls: [],
    broken: new Set(),
    transcript: TOOTH_STORY,
    direction: TOOTH_SHOW,
    nextCallback: () => {
      const jobId = finished.shift()
      return jobId === undefined ? null : callback(jobId, CALLBACK_TOKEN)
    },
    prices: {
      transcribePerMinute: 49,
      translatePerLine: 5,
      transliteratePerThousandCharacters: 200,
      readAloudPerThousandCharacters: 200,
      readStory: 100,
      judgeStory: 2,
      judgeSide: 2,
      dictatePerMinute: 50,
      readPage: 50,
      translatePerThousandCharacters: 200,
      cloneVoicePerThousandCharacters: 200,
      hearClip: 25,
      understand: 2,
    },
    speech: {
      async startTranscription({ beforeStart }) {
        const job = await answer('transcribe', { jobId: crypto.randomUUID() })
        await beforeStart?.(job.jobId)
        finished.push(job.jobId)
        return job
      },
      async readCallback(request) {
        if (request.headers.get('x-callback-token') !== CALLBACK_TOKEN) return null
        return ((await request.json()) as { jobId: string }).jobId
      },
      fetchTranscript: () => looking('fetch', fake.transcript),
    },
    voice: {
      readAloud: () => answer('read_aloud', { audio: madeUpSound(), contentType: 'audio/wav' }),
    },
    spelling: {
      transliterate: ({ text }) => answer('transliterate', `roman(${text})`),
    },
    story: {
      translate: ({ lines, to }) =>
        answer(
          'translate',
          lines.map((line) => `[${to}] ${line}`),
        ),
      suggest: () =>
        answer('suggest', {
          words: [
            { word: 1, meaning: 'tooth' },
            { word: 999, meaning: 'a word he never said' },
          ],
          nextQuestion: 'What did Paati say?',
        }),
      direct: () => answer('direct', fake.direction),
    },
    judge: {
      story: () => answer('judge', { kind: fake.direction.kind, mood: fake.direction.mood }),
      side: () => answer('judge_side', false),
    },
    dictation: {
      startTidying: () => answer('dictate', { jobId: crypto.randomUUID() }),
      fetchLetter: () =>
        looking('letter', { status: 'done', text: 'Dear Meera, the mangoes came. Love, Paati.', seconds: 6 }),
      forgetLetter: () => looking('forget', { status: 'forgotten' }),
    },
    pages: {
      startReading: () => answer('read_pages', { jobId: crypto.randomUUID() }),
      fetchReading: () => looking('reading', { status: 'done', text: 'Page 1', doubtful: [] }),
    },
    translation: {
      translate: ({ text, to }) => answer('translate_letter', `[${to}] ${text}`),
    },
    cloneVoice: {
      readAloud: () => answer('clone_voice', { audio: madeUpSound(), contentType: 'audio/wav' }),
    },
    helper: rehearseHelper(answer),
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
