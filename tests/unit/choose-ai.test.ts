import { describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'
import { TOOTH_STORY } from '../../api/src/integrations/fake'
import { judgeIn, judgePrice } from '../support/judge'

const SARVAM = {
  SARVAM_API_KEY: 'a-very-secret-key',
  SARVAM_CALLBACK_TOKEN: 'a-long-callback-token',
  SARVAM_CALLBACK_URL: 'https://api.anvaya.test/callbacks/speech',
}
const OLLAMA = { OLLAMA_API_KEY: 'another-secret-key', OLLAMA_MODEL: 'some-model' }
const QUESTION = { lines: ['Did you eat?'], from: 'en-IN', to: 'ta-IN' } as const
const WORD = { text: 'பல்', from: 'ta-IN', to: 'en-IN' } as const

/** Notes who was called, and answers every call the same way. */
function outsideWorld(answer: () => Response = () => new Response('{}', { status: 500 })) {
  const called: string[] = []
  const send: typeof fetch = (input) => {
    called.push(new URL(input instanceof Request ? input.url : input).host)
    return Promise.resolve(answer())
  }
  return { called, send }
}

describe('choosing who does the AI work', () => {
  it('rehearses when nothing is chosen, so nothing can cost money by accident', async () => {
    const { called, send } = outsideWorld()
    const ai = chooseAi(SARVAM, send)
    expect(await ai.story.translate({ ...QUESTION, lines: [...QUESTION.lines] })).toEqual(['[ta-IN] Did you eat?'])
    expect(called).toEqual([])
  })

  it('gives every job to the chosen provider', async () => {
    const { called, send } = outsideWorld()
    const ai = chooseAi({ ...SARVAM, AI: 'sarvam' }, send)
    const recording = new Blob(['OggS, then sound'])
    const [audio, bytes] = [recording.stream(), recording.size]
    await Promise.allSettled([
      ai.speech.startTranscription({ audio, bytes, language: 'ta-IN', names: [] }),
      ai.voice.readAloud({ text: 'நன்றி', language: 'ta-IN' }),
      ai.spelling.transliterate(WORD),
      ai.story.translate({ ...QUESTION, lines: [...QUESTION.lines] }),
      judgeIn(ai).story(TOOTH_STORY),
    ])
    expect(called).toEqual(Array.from({ length: 5 }, () => 'api.sarvam.ai'))
  })

  it('lets one job go to somebody else', async () => {
    const { called, send } = outsideWorld()
    const ai = chooseAi({ ...SARVAM, ...OLLAMA, AI: 'sarvam', AI_STORY: 'ollama', AI_VOICE: 'rehearsal' }, send)
    await Promise.allSettled([
      ai.voice.readAloud({ text: 'நன்றி', language: 'ta-IN' }),
      ai.spelling.transliterate(WORD),
      ai.story.translate({ ...QUESTION, lines: [...QUESTION.lines] }),
    ])
    expect(called).toEqual(['api.sarvam.ai', 'ollama.com'])
  })

  it('lets the judging go to somebody else, at their price', async () => {
    const { called, send } = outsideWorld()
    const sarvam = chooseAi({ ...SARVAM, AI_JUDGE: 'sarvam' }, send)
    await judgeIn(sarvam)
      .story(TOOTH_STORY)
      .catch(() => null)
    expect(called).toEqual(['api.sarvam.ai'])
    await judgeIn(chooseAi({ ...SARVAM, AI: 'sarvam', AI_JUDGE: 'rehearsal' }, send)).story(TOOTH_STORY)
    expect(called).toHaveLength(1)

    const price = judgePrice(sarvam)
    expect(price).toBeGreaterThan(0)
    expect(price).toBe(judgePrice(chooseAi({ ...SARVAM, AI: 'sarvam' })))
    expect(Number.isInteger(price)).toBe(true)
  })

  it.each([
    [{ AI: 'nobody' }, 'AI=nobody is not a provider. Choose rehearsal, sarvam or ollama.'],
    [{ AI_VOICE: 'ollama', ...OLLAMA }, 'ollama cannot do this job: AI_VOICE'],
    [{ AI_JUDGE: 'ollama', ...OLLAMA }, 'ollama cannot do this job: AI_JUDGE'],
    [{ AI: 'sarvam' }, 'Missing setting: SARVAM_API_KEY'],
    [{ ...SARVAM, AI: 'sarvam', SARVAM_CALLBACK_TOKEN: '' }, 'Missing setting: SARVAM_CALLBACK_TOKEN'],
  ])('refuses to start with a wrong setting: %o', (settings, message) => {
    expect(() => chooseAi(settings)).toThrow(message)
  })

  it('never repeats the key, the story or the answer when a provider fails', async () => {
    const { send } = outsideWorld(() => new Response('a-very-secret-key said பல்', { status: 402 }))
    const failure: unknown = await chooseAi({ ...SARVAM, AI: 'sarvam' }, send)
      .spelling.transliterate(WORD)
      .catch((error: unknown) => error)
    expect(failure).toMatchObject({ name: 'Sarvam402', message: 'Sarvam answered 402' })
  })
})
