import type { Prices, StoryPort } from '../ports'
import { answerIn, asMessages, createStoryReader } from '../chat'

const MINUTES_2 = 120_000

/** Paid by subscription, so no call has a price. */
export const ollamaPrices: Pick<Prices, 'translatePerLine' | 'readStory'> = { translatePerLine: 0, readStory: 0 }

/** A second reader for trying things out. Never for a real family's stories: they agreed to Sarvam only. */
export function createOllamaStory(needs: { apiKey: string; model: string; send: typeof fetch }): StoryPort {
  return createStoryReader(async (input) => {
    const response = await needs.send('https://ollama.com/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${needs.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: needs.model, ...asMessages(input) }),
      signal: AbortSignal.timeout(MINUTES_2),
    })
    if (!response.ok) throw new OllamaError(response.status)
    return answerIn(await response.json())
  })
}

class OllamaError extends Error {
  constructor(status: number) {
    super(`Ollama answered ${String(status)}`)
    this.name = `Ollama${String(status)}`
  }
}
