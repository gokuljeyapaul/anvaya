import { openAsBlob } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Transcript } from '@anvaya/shared'
import { afterAll, describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'
import type { StoryPort } from '../../api/src/integrations/ports'
import { TOOTH_STORY } from '../../api/src/integrations/fake'
import { linesOf, textOf } from '../../api/src/jobs/lines'
import { scenesOf } from '../../api/src/jobs/scenes'
import { judgeIn } from '../support/judge'
import { recordedService } from '../support/recorded'

/** A made-up story in a made voice, in the format a phone records. */
const STORY = fileURLToPath(new URL('../recorded/tooth-story.webm', import.meta.url))
const SLOW = 90_000
const TOKEN = 'a-long-callback-token'

const sarvam = recordedService('sarvam')
const ollama = recordedService('ollama')
const ai = chooseAi(
  {
    AI: 'sarvam',
    // While recording, the network layer swaps in the real keys.
    SARVAM_API_KEY: 'swapped-on-the-way',
    SARVAM_CALLBACK_TOKEN: TOKEN,
    SARVAM_CALLBACK_URL: 'https://api.anvaya.test/callbacks/speech',
  },
  sarvam.send,
)
const other = chooseAi(
  { AI_STORY: 'ollama', OLLAMA_API_KEY: 'swapped-on-the-way', OLLAMA_MODEL: 'gpt-oss:20b' },
  ollama.send,
)
const rehearsal = chooseAi({})

afterAll(() => {
  sarvam.save()
  ollama.save()
})

/** While recording, the real service needs a moment. */
async function transcriptWhenReady(jobId: string): Promise<Transcript> {
  for (let tries = 0; tries < 20 && sarvam.recording; tries++) {
    const transcript = await ai.speech.fetchTranscript(jobId).catch(() => null)
    if (transcript) return transcript
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  return ai.speech.fetchTranscript(jobId)
}

const heard = (async () => {
  const recording = await openAsBlob(STORY)
  const [audio, bytes] = [recording.stream(), recording.size]
  const { jobId } = await ai.speech.startTranscription({ audio, bytes, language: 'ta-IN', names: ['Arjun', 'Paati'] })
  return { jobId, transcript: await transcriptWhenReady(jobId) }
})()

describe('Sarvam, played back', () => {
  it(
    'writes the story down, with a time for every word',
    async () => {
      const { transcript } = await heard
      expect(Transcript.parse(transcript)).toEqual(transcript)
      expect(textOf(transcript.words)).toContain('பல்')
      expect(transcript.words.every(({ startMs, endMs }) => endMs >= startMs)).toBe(true)
      expect(transcript.words.at(-1)?.endMs).toBeGreaterThan(8000)
    },
    SLOW,
  )

  it('believes a finished message only with the right token', async () => {
    const message = (token: string, body: string) =>
      new Request('https://api.anvaya.test/callbacks/speech', {
        method: 'POST',
        headers: { 'x-sarvam-job-callback-token': token },
        body,
      })
    expect(await ai.speech.readCallback(message(TOKEN, '{"job_id":"job-1","job_state":"Completed"}'))).toBe('job-1')
    expect(await ai.speech.readCallback(message('a-guess', '{"job_id":"job-1"}'))).toBeNull()
    expect(await ai.speech.readCallback(message('', '{"job_id":"job-1"}'))).toBeNull()
    expect(await ai.speech.readCallback(message(TOKEN, 'not json'))).toBeNull()
  })

  it(
    'reads aloud',
    async () => {
      const { audio, contentType } = await ai.voice.readAloud({ text: 'நன்றி அப்பா.', language: 'ta-IN' })
      expect(contentType).toBe('audio/mpeg')
      expect(audio.byteLength).toBeGreaterThan(1000)
    },
    SLOW,
  )

  it('has no voice for a language Bulbul does not speak', async () => {
    await expect(ai.voice.readAloud({ text: 'x', language: 'ur-IN' })).rejects.toThrow()
  })

  it(
    'spells a word in the letters somebody can read',
    async () => {
      const spell = (from: 'ta-IN' | 'hi-IN' | 'ur-IN', to: 'en-IN' | 'ta-IN', text: string) =>
        ai.spelling.transliterate({ text, from, to })
      expect(await spell('ta-IN', 'en-IN', 'பல்')).toMatch(/^pal/iu)
      // Going through English to Tamil letters gave தாடி: a beard, not a grandmother.
      expect(await spell('hi-IN', 'ta-IN', 'दादी')).toMatch(/^da+di$/iu)
      expect(await spell('ta-IN', 'ta-IN', 'பல்')).toBe('பல்')
      expect(await spell('ur-IN', 'en-IN', 'دادی')).toBe('دادی')
    },
    SLOW,
  )
})

/** Every reader keeps the same promises, whoever it is. How good the answers are is for the evals, not for tests. */
describe.each<[string, StoryPort]>([
  ['sarvam', ai.story],
  ['ollama', other.story],
])('the story, read by %s', (_name, story) => {
  it(
    'gives one caption for every line',
    async () => {
      const { transcript } = await heard
      const lines = linesOf(transcript.words).map((line) => line.text)
      const captions = await story.translate({ lines, from: 'ta-IN', to: 'en-IN' })
      expect(captions).toHaveLength(lines.length)
      expect(captions.every((caption) => /\p{Script=Latin}/u.test(caption))).toBe(true)
    },
    SLOW,
  )

  it(
    'suggests words he really said, and something to ask next',
    async () => {
      const { transcript } = await heard
      const { words, nextQuestion } = await story.suggest({ transcript, language: 'en-IN' })
      expect(words.length).toBeGreaterThan(0)
      expect(words.every(({ word }) => transcript.words[word] !== undefined)).toBe(true)
      expect(nextQuestion).toContain('?')
    },
    SLOW,
  )

  it(
    'plans scenes that survive our checks',
    async () => {
      const { transcript } = await heard
      const direction = await story.direct(transcript)
      expect(['memory', 'tale', 'recipe', 'other']).toContain(direction.kind)
      expect(['gentle', 'sad', 'unsure']).toContain(direction.mood)
      const allowed = { ...direction, kind: 'memory', mood: 'gentle' }
      expect(scenesOf(transcript.words, allowed).length).toBeGreaterThan(1)
    },
    SLOW,
  )
})

it(
  'keeps every scene Sarvam planned for the tooth story, with the tree he only imagined',
  async () => {
    const { transcript } = await heard
    const direction = await ai.story.direct(transcript)
    const scenes = scenesOf(transcript.words, { ...direction, mood: 'gentle' })

    expect(scenes).toHaveLength(4)
    expect(scenes.filter(({ objects }) => objects.includes('tree'))).toMatchObject([{ imagined: true }])
    for (const { fromWord, toWord, quote } of scenes) {
      expect(quote).toBe(textOf(transcript.words.slice(fromWord, toWord + 1)))
    }
  },
  SLOW,
)

it('rehearsal answers every job too', async () => {
  const inUse = ['speech', 'voice', 'spelling', 'story', 'judge', 'helper']
  const ports = [...inUse, 'dictation', 'pages', 'translation', 'cloneVoice', 'prices']
  expect(Object.keys(rehearsal).toSorted()).toEqual(ports.toSorted())
  expect(await rehearsal.story.translate({ lines: ['a', 'b'], from: 'en-IN', to: 'ta-IN' })).toHaveLength(2)
  // So whoever builds the theatre sees a show without paying anybody.
  expect(await judgeIn(rehearsal).story(TOOTH_STORY)).toEqual({ kind: 'memory', mood: 'gentle' })
})
