import type { Prices, StoryPort } from '../ports'
import type { AppWordsPort } from '../app-words-port'
import { answerIn, asMessages, createStoryReader } from '../chat'
import { createAppWordsBy } from '../chat/app-words'
import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'

const MINUTES_2 = 120_000

/** Paid by subscription, so no call has a price. */
export const ollamaPrices: Pick<Prices, 'translatePerLine' | 'readStory'> = { translatePerLine: 0, readStory: 0 }

interface OllamaNeeds {
  apiKey: string
  model: string
  send: typeof fetch
}

/** A second reader for trying things out. Never for a real family's stories: they agreed to Sarvam only. */
export const createOllamaStory = (needs: OllamaNeeds): StoryPort =>
  createStoryReader(async (input) => answerIn(await ask(needs, asMessages(input))))

/** For the public words of the app, which are nobody's story. */
export const createOllamaAppWords = (needs: OllamaNeeds & { effort?: 'none' }): AppWordsPort =>
  createAppWordsBy({
    mostPaise: () => 0,
    ask: async ({ format, ...question }) => ({
      answer: answerIn(await ask(needs, bodyOf(question, format, needs.effort))),
      paise: 0,
    }),
  })

/** Some models think for minutes first, unless they are told not to. */
const bodyOf = (question: Parameters<typeof asMessages>[0], format: object, effort?: 'none') => ({
  ...{ response_format: format, ...(effort && { reasoning_effort: effort }) },
  ...asMessages(question),
})

async function ask({ apiKey, model, send }: OllamaNeeds, body: object): Promise<unknown> {
  const response = await send('https://ollama.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, ...body }),
    signal: AbortSignal.timeout(MINUTES_2),
  })
  if (!response.ok) throw new HttpFailed('Ollama', response.status)
  return jsonFrom(response)
}
