import { answerIn, asMessages } from '../chat'
import { createAppWordsBy } from '../chat/app-words'
import type { AppWordsQuestion } from '../chat/app-words'
import type { AppWordsPort } from '../app-words-port'
import { chatPrices } from './chat-prices'
import { createClient } from './client'
import type { SarvamNeeds } from './client'

/** With "medium" it thinks first, as for stories, and that counts too. */
const MOST_WRITING = 16_000
/** Nobody waits in front of a screen, and an answer that comes too late is paid for too. */
const MINUTES_5 = 300_000

/** The chat model, not Sarvam Translate, which costs more. */
export function createAppWords(needs: SarvamNeeds): AppWordsPort {
  const call = createClient({ ...needs, longestWaitMs: MINUTES_5 })
  return createAppWordsBy({
    mostPaise: (question) => {
      // A letter can be more than one token, but never more than its bytes.
      const bytes = new TextEncoder().encode(JSON.stringify(bodyFor(question))).length
      return bytes * chatPrices.perTokenIn + MOST_WRITING * chatPrices.perTokenOut
    },
    async ask(question) {
      const answer = await call('/v2/chat/completions', bodyFor(question))
      return { answer: answerIn(answer), paise: paiseIn(answer) }
    },
  })
}

const bodyFor = ({ format, ...question }: AppWordsQuestion) => ({
  model: 'sarvam-105b',
  reasoning_effort: 'medium',
  max_tokens: MOST_WRITING,
  response_format: format,
  ...asMessages(question),
})

/** By its own count. Null when it doesn't say. */
function paiseIn(answer: unknown): number | null {
  const { usage } = (answer ?? {}) as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } }
  const { prompt_tokens: read, completion_tokens: wrote } = usage ?? {}
  if (typeof read !== 'number' || typeof wrote !== 'number') return null
  return read * chatPrices.perTokenIn + wrote * chatPrices.perTokenOut
}
